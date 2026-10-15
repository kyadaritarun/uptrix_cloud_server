import React, { useState, useRef } from 'react';
import { X, Rocket, GitBranch, Globe, Folder, Key, UploadCloud, CheckCircle2, FileArchive, FolderTree, Sliders, ChevronDown, ChevronRight, AlertTriangle } from 'lucide-react';

export default function DeployModal({ isOpen, onClose, onDeploy, existingDeployments = [] }) {
  const [sourceType, setSourceType] = useState('git'); // 'git' or 'zip'
  const [selectedFile, setSelectedFile] = useState(null);
  const [zipBase64, setZipBase64] = useState('');

  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [deployPath, setDeployPath] = useState('');
  const [subDir, setSubDir] = useState('');
  const [envVars, setEnvVars] = useState('');
  const [showEnv, setShowEnv] = useState(false);
  const [repoUrl, setRepoUrl] = useState('');
  const [gitToken, setGitToken] = useState('');
  const [branch, setBranch] = useState('main');
  const [type, setType] = useState('Node.js');
  const [port, setPort] = useState('3005');
  const [buildCommand, setBuildCommand] = useState('npm install && npm run build --if-present');
  const [startCommand, setStartCommand] = useState('');
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef(null);

  if (!isOpen) return null;

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 100 * 1024 * 1024) {
      alert('This archive is over 100 MB. Re-create it without node_modules and .git (they are rebuilt on the server), or use the Git source.');
    }
    setSelectedFile(file);
    if (!name) {
      setName(file.name.replace(/\.[^/.]+$/, '').toLowerCase().replace(/[^a-z0-9_-]/g, ''));
    }
    const reader = new FileReader();
    reader.onload = () => {
      setZipBase64(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleTypeChange = (newType) => {
    setType(newType);
    if (newType === 'Node.js') {
      setPort('3005');
      setBuildCommand('npm install && npm run build --if-present');
      setStartCommand('');
    } else if (newType === 'Python') {
      setPort('8000');
      setBuildCommand('pip install -r requirements.txt');
      setStartCommand('');
    } else if (newType === 'Dockerfile') {
      setPort('80');
      setBuildCommand('docker build -t app .');
      setStartCommand('docker run -d -p 80:80 app');
    } else if (newType === 'Static') {
      setPort('3005');
      setBuildCommand('npm install && npm run build');
      setStartCommand('');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (sourceType === 'zip' && !zipBase64) {
      alert('Please select a ZIP file to upload.');
      return;
    }

    setLoading(true);
    try {
      let finalRepoUrl = repoUrl ? repoUrl.trim() : '';
      if (gitToken && gitToken.trim() && finalRepoUrl.startsWith('https://')) {
        finalRepoUrl = finalRepoUrl.replace('https://', `https://${gitToken.trim()}@`);
      }

      const defaultName = selectedFile 
        ? selectedFile.name.replace(/\.[^/.]+$/, '').toLowerCase().replace(/[^a-z0-9_-]/g, '')
        : 'my-awesome-app';

      await onDeploy({
        name: name || defaultName,
        sourceType,
        zipBase64: sourceType === 'zip' ? zipBase64 : null,
        zipFileName: selectedFile ? selectedFile.name : null,
        domain: domain ? domain.trim() : '',
        deployPath: deployPath ? deployPath.trim() : '',
        subDir: subDir ? subDir.trim() : '',
        envVars: envVars ? envVars.trim() : '',
        repoUrl: sourceType === 'git' ? finalRepoUrl : '',
        branch,
        type,
        port: parseInt(port, 10) || 3000,
        buildCommand,
        startCommand
      });
      onClose();
    } catch (err) {
      alert('Deployment failed: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-fadeIn" onClick={onClose}>
      <div 
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]" 
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-cyan-50 dark:bg-cyan-950/50 flex items-center justify-center text-cyan-600 dark:text-cyan-400">
              <Rocket size={20} />
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Deploy New Application</h3>
          </div>
          <button 
            type="button" 
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-y-auto">
          <div className="p-6 space-y-5">
            {/* Deployment Source Switcher: Git vs ZIP */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                Deployment Source
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setSourceType('git')}
                  className={`flex items-center justify-center gap-2 py-3 px-4 rounded-xl border text-sm font-bold transition-all ${
                    sourceType === 'git'
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-600 text-indigo-700 dark:text-indigo-300 shadow-sm ring-1 ring-indigo-600/20'
                      : 'bg-white dark:bg-slate-850 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <GitBranch size={16} />
                  <span>Git Repository</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSourceType('zip')}
                  className={`flex items-center justify-center gap-2 py-3 px-4 rounded-xl border text-sm font-bold transition-all ${
                    sourceType === 'zip'
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-600 text-emerald-700 dark:text-emerald-300 shadow-sm ring-1 ring-emerald-600/20'
                      : 'bg-white dark:bg-slate-850 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <UploadCloud size={16} />
                  <span>Upload ZIP Archive</span>
                </button>
              </div>
            </div>

            {/* ZIP File Upload Zone */}
            {sourceType === 'zip' && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Project Archive (.zip)
                </label>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  accept=".zip,.tar.gz"
                  className="hidden"
                />
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className={`p-6 border-2 border-dashed rounded-xl text-center cursor-pointer transition ${
                    selectedFile
                      ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/30'
                      : 'border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 hover:border-indigo-400 dark:hover:border-indigo-500'
                  }`}
                >
                  {selectedFile ? (
                    <div className="flex flex-col items-center gap-2">
                      <CheckCircle2 size={32} className="text-emerald-600 dark:text-emerald-400" />
                      <div className="text-sm font-bold text-slate-900 dark:text-white">{selectedFile.name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB • Ready to upload & extract
                      </div>
                      <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline mt-1">
                        Click to choose a different file
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-2">
                      <FileArchive size={32} className="text-slate-400" />
                      <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
                        Click to choose or drop your project .zip
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Compress your project folder into a .zip and upload directly
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Application Name */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Application Name
              </label>
              <input
                type="text"
                placeholder="e.g. backend-api or web-store"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
              />
              {existingDeployments?.find((d) => d.name?.toLowerCase() === (name || '').trim().toLowerCase()) && (
                <div className="flex items-start gap-2 p-2.5 mt-2 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg text-xs text-amber-800 dark:text-amber-200">
                  <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-500" />
                  <span>
                    An app named <strong>"{name}"</strong> is already deployed! Deploying with this exact name will <strong>replace / overwrite</strong> it. To run frontend and backend side-by-side, give each a unique name (e.g. <code>{name}-backend</code> or <code>{name}-api</code>).
                  </span>
                </div>
              )}
            </div>

            {/* Domain input */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Domain / Subdomain(s) (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. dev.mydomain.com, career.mydomain.com, hire.mydomain.com"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
              />
              <span className="block text-xs text-slate-500 dark:text-slate-400 mt-1">
                Enter one or multiple domains separated by commas or spaces. Point DNS <strong>A Record(s)</strong> to your server IP for automated Nginx reverse proxy and SSL.
              </span>
            </div>

            {/* Custom Deploy Directory Path */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Deploy Directory Path (Optional)
              </label>
              <input
                type="text"
                placeholder={name ? `/opt/uptrix-apps/${name}` : '/opt/uptrix-apps/my-app'}
                value={deployPath}
                onChange={(e) => setDeployPath(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg text-xs font-mono text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
              />
              {(() => {
                const cleanRepo = (repoUrl || '').trim().replace(/\.git$/, '');
                if (!cleanRepo) return null;
                const existingClone = existingDeployments?.find((d) => d.repoUrl && d.repoUrl.replace(/\.git$/, '') === cleanRepo);
                if (!existingClone) return null;
                const sharedPath = existingClone.deployPath || `/opt/uptrix-apps/${existingClone.name}`;
                if (deployPath === sharedPath) {
                  return (
                    <span className="block text-xs text-emerald-600 dark:text-emerald-400 mt-1 font-medium">
                      ✓ Sharing repository folder <code>{sharedPath}</code> with <strong>{existingClone.name}</strong> (no duplicate folder!).
                    </span>
                  );
                }
                return (
                  <button
                    type="button"
                    onClick={() => setDeployPath(sharedPath)}
                    className="mt-1.5 text-xs text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 font-medium text-left"
                  >
                    📁 Click here to share existing folder <code>{sharedPath}</code> (monorepo — avoids creating a 2nd folder!)
                  </button>
                );
              })()}
              {!deployPath && (
                <span className="block text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Defaults to <code>/opt/uptrix-apps/&lt;name&gt;</code>.
                </span>
              )}
            </div>

            {/* Subdirectory / Subfolder */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Subdirectory / Working Folder (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. backend (leave blank if project is in root)"
                value={subDir}
                onChange={(e) => setSubDir(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg text-xs font-mono text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
              />
              <span className="block text-xs text-slate-500 dark:text-slate-400 mt-1">
                For monorepos (e.g. <code>server</code> or <code>client</code>), enter the folder name here.
              </span>
              <p className="text-[11px] text-indigo-600 dark:text-indigo-400 mt-1 font-medium">
                💡 <strong>Tip for Monorepos:</strong> To run both <code>client</code> and <code>server</code> simultaneously, deploy them as two separate apps with unique <strong>Application Names</strong> (e.g. <code>cloud-client</code> and <code>cloud-server</code>) and different ports!
              </p>
            </div>

            {/* Environment Variables (.env) */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 bg-slate-50/50 dark:bg-slate-950/40">
              <div 
                className="flex items-center justify-between cursor-pointer select-none"
                onClick={() => setShowEnv(!showEnv)}
              >
                <div className="flex items-center gap-2">
                  <Sliders size={14} className="text-purple-500" />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Environment Variables (.env)
                  </span>
                  {envVars && (
                    <span className="text-[10px] bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 font-bold px-2 py-0.5 rounded-full">
                      Configured
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 font-semibold">
                  <span>{showEnv ? 'Hide' : 'Configure / Add .env'}</span>
                  {showEnv ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </div>
              </div>

              {showEnv && (
                <div className="mt-3">
                  <textarea
                    rows={4}
                    placeholder={`PORT=3000\nDATABASE_URL=mongodb://localhost:27017/mydb\nJWT_SECRET=supersecret123\nAPI_KEY=xyz...`}
                    value={envVars}
                    onChange={(e) => setEnvVars(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-lg text-xs font-mono text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                  />
                  <span className="block text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Paste your <code>.env</code> file content here. Existing <code>.env</code> in your repository/archive is preserved automatically.
                  </span>
                </div>
              )}
            </div>

            {/* Stack Runtime Selector */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                Stack Runtime
              </label>
              <div className="grid grid-cols-4 gap-2">
                {['Node.js', 'Python', 'Dockerfile', 'Static'].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleTypeChange(t)}
                    className={`py-2 px-3 text-xs font-bold rounded-lg border transition ${
                      type === t
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'bg-white dark:bg-slate-850 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {/* Git Fields (when sourceType === 'git') */}
            {sourceType === 'git' && (
              <>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Git Repository URL
                  </label>
                  <input
                    type="url"
                    placeholder="https://github.com/username/repository.git"
                    value={repoUrl}
                    onChange={(e) => setRepoUrl(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    GitHub Token / Access Token (Private Repositories)
                  </label>
                  <input
                    type="password"
                    placeholder="ghp_xxxxxxxxxxxxxxxxxxxx (Leave blank if public)"
                    value={gitToken}
                    onChange={(e) => setGitToken(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg text-xs font-mono text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Branch
                  </label>
                  <input
                    type="text"
                    placeholder="main"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Application Port
              </label>
              <input
                type="number"
                placeholder="3005"
                value={port}
                onChange={(e) => setPort(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Internal VPS port (e.g. 3005, 3002). Avoid 3000 (reserved by existing server).
              </p>
              {(() => {
                const conflict = existingDeployments?.find((d) => String(d.port) === String(port)?.trim() && d.name?.toLowerCase() !== (name || '').trim().toLowerCase());
                if (!conflict) return null;
                return (
                  <div className="flex items-start gap-2 p-2.5 mt-2 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg text-xs text-rose-800 dark:text-rose-200">
                    <AlertTriangle size={15} className="shrink-0 mt-0.5 text-rose-500" />
                    <span>
                      Port <strong>{port}</strong> is already used by <strong>"{conflict.name}"</strong>. Please choose a different port (e.g. 5001 or 3006) to avoid collision.
                    </span>
                  </div>
                );
              })()}
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Build Command
              </label>
              <input
                type="text"
                value={buildCommand}
                onChange={(e) => setBuildCommand(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Start Command {type === 'Static' && <span className="text-[10px] text-cyan-500 font-normal lowercase">(leave empty for static)</span>}
              </label>
              <input
                type="text"
                value={startCommand}
                placeholder={type === 'Static' ? "Leave empty: NovaCloud automatically serves dist/ folder" : "Leave empty to auto-detect (npm start, main file...)"}
                onChange={(e) => setStartCommand(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
              />
              {type === 'Static' && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Keep empty for static apps. Do not use <code>npm run dev</code> here.
                </p>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 px-6 py-4 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800">
            <button 
              type="button" 
              onClick={onClose}
              className="px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button 
              type="submit" 
              disabled={loading}
              className="px-5 py-2 text-sm font-bold text-white bg-cyan-600 hover:bg-cyan-700 rounded-lg shadow-sm hover:shadow transition disabled:opacity-50"
            >
              {loading ? 'Processing & Deploying...' : (sourceType === 'zip' ? 'Upload & Deploy' : 'Deploy Application')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
