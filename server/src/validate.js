// Input validation for anything that ends up inside a shell command, a path or an nginx file.

const FORBIDDEN_DEPLOY_ROOTS = [
  '/', '/bin', '/boot', '/dev', '/etc', '/lib', '/lib32', '/lib64', '/proc', '/root',
  '/run', '/sbin', '/sys', '/usr', '/var', '/home', '/opt', '/tmp'
];

const TYPES = ['Node.js', 'Python', 'Static', 'Dockerfile'];

const RE = {
  branch: /^[A-Za-z0-9][A-Za-z0-9._\/-]{0,99}$/,
  subDir: /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/,
  absPath: /^\/[A-Za-z0-9._\/-]+$/,
  domain: /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/,
  httpsRepo: /^https:\/\/[A-Za-z0-9._~%+\-:@\/]+$/,
  sshRepo: /^(ssh:\/\/)?git@[A-Za-z0-9.-]+[:\/][A-Za-z0-9._\/-]+$/
};

/** Remove credentials from a git URL: https://TOKEN@github.com/x/y -> https://github.com/x/y */
export function stripUrlCredentials(url) {
  return String(url || '').replace(/^(https?:\/\/)[^@\/\s]+@/i, '$1');
}

/** Hide secrets that may appear in log lines / error output. */
export function maskSecrets(text) {
  return String(text ?? '')
    .replace(/(https?:\/\/)[^@\/\s:]+(?::[^@\/\s]*)?@/gi, '$1***@')
    .replace(/\b(ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{10,}/g, '***');
}

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
    this.status = 400;
  }
}

const str = (v) => (v === undefined || v === null ? '' : String(v)).trim();

export function sanitizeAppName(name) {
  return str(name).toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 48);
}

/**
 * Validate and normalise a deploy request. Throws ValidationError with a readable message.
 * Free-form commands (build/start) are allowed on purpose - they are the whole point of a deploy
 * tool - but they are only reachable by an authenticated admin and are never string-interpolated
 * into the SSH exec line (see DeployManager).
 */
export function validateDeployConfig(input, { sshUser = '', uploadLimitMb = 150 } = {}) {
  const errors = [];

  const type = TYPES.includes(input.type) ? input.type : 'Node.js';
  const name = sanitizeAppName(input.name);
  if (!name) errors.push('Application name is required (letters, numbers, - and _).');

  const portText = str(input.port);
  const port = /^\d{1,5}$/.test(portText) ? parseInt(portText, 10) : NaN;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push('Port must be a number between 1 and 65535.');
  } else if (port < 1024 && sshUser !== 'root' && type !== 'Dockerfile') {
    errors.push(`Port ${port} needs root. Use a port >= 1024 (e.g. 3000) and set a domain so nginx serves it on 80/443.`);
  }

  const sourceType = input.sourceType === 'zip' ? 'zip' : 'git';

  let repoUrl = str(input.repoUrl);
  if (sourceType === 'git' && repoUrl) {
    if (!(RE.httpsRepo.test(repoUrl) || RE.sshRepo.test(repoUrl))) {
      errors.push('Repository URL must look like https://github.com/user/repo.git or git@github.com:user/repo.git');
    }
  } else if (sourceType === 'zip') {
    repoUrl = '';
  }

  const branch = str(input.branch) || 'main';
  if (!RE.branch.test(branch) || branch.includes('..')) errors.push('Branch name contains invalid characters.');

  let domain = str(input.domain).toLowerCase();
  if (domain) {
    const domainList = domain.split(/[\s,]+/).map((d) => d.trim()).filter(Boolean);
    for (const d of domainList) {
      if (!RE.domain.test(d)) {
        errors.push(`Domain "${d}" looks invalid (example: app.example.com).`);
      }
    }
    domain = domainList.join(' ');
  }

  let deployPath = str(input.deployPath).replace(/\/+$/, '');
  if (deployPath) {
    if (!RE.absPath.test(deployPath) || deployPath.split('/').includes('..')) {
      errors.push('Deploy path must be an absolute path with letters, numbers, . _ - / only.');
    } else if (FORBIDDEN_DEPLOY_ROOTS.includes(deployPath)) {
      errors.push(`Deploy path "${deployPath}" is a protected system folder. Use a sub-folder such as ${deployPath}/myapp.`);
    }
  }

  const subDir = str(input.subDir).replace(/^\/+|\/+$/g, '');
  if (subDir && (!RE.subDir.test(subDir) || subDir.split('/').includes('..'))) {
    errors.push('Subdirectory may only contain letters, numbers, . _ - and /, and cannot contain "..".');
  }

  const buildCommand = str(input.buildCommand);
  const startCommand = str(input.startCommand);
  if (buildCommand.length > 2000 || startCommand.length > 2000) errors.push('Build/start command is too long.');
  if (/\0/.test(buildCommand + startCommand)) errors.push('Commands contain invalid characters.');

  const envVars = typeof input.envVars === 'string' ? input.envVars : '';
  if (envVars.length > 100_000) errors.push('Environment variables block is too large.');

  let zipBase64 = '';
  let zipFileName = '';
  if (sourceType === 'zip') {
    zipFileName = str(input.zipFileName).replace(/[^A-Za-z0-9._-]/g, '_') || 'app.zip';
    zipBase64 = typeof input.zipBase64 === 'string' ? input.zipBase64.replace(/^data:.*?;base64,/, '') : '';
    if (!zipBase64) errors.push('No archive was received. Choose a .zip file and try again.');
    // base64 is ~4/3 of the real size
    if (zipBase64.length * 0.75 > uploadLimitMb * 1024 * 1024) {
      errors.push(`Archive is larger than ${uploadLimitMb} MB. Remove node_modules/.git before zipping, or use the Git source.`);
    }
  }

  if (errors.length) throw new ValidationError(errors.join(' '));

  return {
    name, type, port, sourceType, repoUrl, branch, domain, deployPath, subDir,
    buildCommand, startCommand, envVars, zipBase64, zipFileName
  };
}
