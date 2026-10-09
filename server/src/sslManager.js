import { sshManager } from './sshManager.js';

function parseCertbotOutput(raw) {
  const certs = [];
  if (!raw || raw.includes('NONE') || !raw.includes('Certificate Name:')) return certs;

  const certBlocks = raw.split(/Certificate Name:\s+/i);
  for (let i = 1; i < certBlocks.length; i++) {
    const block = certBlocks[i];
    const lines = block.split('\n');
    const name = lines[0].trim();
    
    const serialMatch = block.match(/Serial Number:\s*([a-f0-9]+)/i);
    const keyTypeMatch = block.match(/Key Type:\s*([^\n]+)/i);
    const domainsMatch = block.match(/Domains:\s*([^\n]+)/i);
    const expiryMatch = block.match(/Expiry Date:\s*([^\n(]+)(?:\(([^)]+)\))?/i);
    const certPathMatch = block.match(/Certificate Path:\s*([^\n]+)/i);
    const keyPathMatch = block.match(/Private Key Path:\s*([^\n]+)/i);
    
    const domainsStr = domainsMatch ? domainsMatch[1].trim() : name;
    const domainList = domainsStr.split(/\s+/).filter(Boolean);
    const expiryDate = expiryMatch ? expiryMatch[1].trim() : '';
    const validityStr = expiryMatch && expiryMatch[2] ? expiryMatch[2].trim() : '';
    
    let daysRemaining = null;
    let isExpired = /EXPIRED/i.test(validityStr);
    const daysMatch = validityStr.match(/VALID:\s*(\d+)\s*days?/i);
    if (daysMatch) {
      daysRemaining = parseInt(daysMatch[1], 10);
      isExpired = false;
    } else if (expiryDate) {
      const exp = new Date(expiryDate);
      if (!isNaN(exp.getTime())) {
        daysRemaining = Math.round((exp.getTime() - Date.now()) / (1000 * 3600 * 24));
        if (daysRemaining <= 0) isExpired = true;
      }
    }
    
    certs.push({
      name,
      domains: domainList,
      primaryDomain: domainList[0] || name,
      serialNumber: serialMatch ? serialMatch[1].trim() : '',
      keyType: keyTypeMatch ? keyTypeMatch[1].trim() : 'ECDSA',
      expiryDate,
      validity: validityStr,
      daysRemaining: daysRemaining !== null ? daysRemaining : (isExpired ? 0 : 30),
      isExpired,
      certPath: certPathMatch ? certPathMatch[1].trim() : '',
      keyPath: keyPathMatch ? keyPathMatch[1].trim() : '',
      issuer: "Let's Encrypt",
      hasHttps: !isExpired
    });
  }
  return certs;
}

function parseNginxDomains(raw) {
  const domainsSet = new Set();
  const lines = (raw || '').split('\n');
  for (const line of lines) {
    const match = line.match(/server_name\s+([^;]+);/);
    if (match) {
      const parts = match[1].trim().split(/\s+/);
      for (const p of parts) {
        const cleaned = p.replace(/^[*.]+/g, '').trim().toLowerCase();
        if (cleaned && cleaned !== '_' && cleaned !== 'localhost' && cleaned !== '$server_name' && cleaned.includes('.')) {
          domainsSet.add(cleaned);
        }
      }
    }
  }
  return Array.from(domainsSet).sort();
}

class SSLManager {
  async getSslInfo() {
    if (!sshManager.isConnected || !sshManager.conn) {
      return {
        certbotInstalled: false,
        nginxInstalled: false,
        autoRenewActive: false,
        certificates: [],
        domains: [],
        stats: { totalCerts: 0, validCerts: 0, expiringSoon: 0, expiredCerts: 0 }
      };
    }

    try {
      const script = `
        echo "===CERTBOT==="
        which certbot 2>/dev/null || echo "NO_CERTBOT"
        echo "===CERTS==="
        certbot certificates 2>/dev/null || echo "NONE"
        echo "===NGINX==="
        which nginx 2>/dev/null || echo "NO_NGINX"
        echo "===DOMAINS==="
        grep -rn "server_name" /etc/nginx/sites-available/ /etc/nginx/sites-enabled/ 2>/dev/null || echo ""
        echo "===TIMER==="
        systemctl is-active certbot.timer 2>/dev/null || systemctl is-active certbot 2>/dev/null || echo "inactive"
      `;

      const res = await sshManager.executeSudoScript(script);
      const out = res.stdout || '';

      const certbotInstalled = !out.includes('NO_CERTBOT') && out.includes('===CERTBOT===');
      const nginxInstalled = !out.includes('NO_NGINX') && out.includes('===NGINX===');
      const timerSection = out.split('===TIMER===')[1]?.trim() || '';
      const autoRenewActive = timerSection.includes('active');

      const certsSection = out.split('===CERTS===')[1]?.split('===NGINX===')[0] || '';
      const certificates = parseCertbotOutput(certsSection);

      const domainsSection = out.split('===DOMAINS===')[1]?.split('===TIMER===')[0] || '';
      const discoveredHostDomains = parseNginxDomains(domainsSection);

      // Match discovered domains against certificates to find which have active HTTPS
      const domains = discoveredHostDomains.map((domain) => {
        const matchingCert = certificates.find((c) =>
          c.domains.includes(domain) || c.primaryDomain === domain || c.name === domain
        );

        return {
          domain,
          hasSsl: Boolean(matchingCert && !matchingCert.isExpired),
          certName: matchingCert ? matchingCert.name : null,
          expiryDate: matchingCert ? matchingCert.expiryDate : null,
          daysRemaining: matchingCert ? matchingCert.daysRemaining : null,
          isExpired: matchingCert ? matchingCert.isExpired : null,
          status: matchingCert
            ? (matchingCert.isExpired ? 'expired' : (matchingCert.daysRemaining <= 14 ? 'expiring_soon' : 'active'))
            : 'unsecured'
        };
      });

      // Statistics
      let validCerts = 0;
      let expiringSoon = 0;
      let expiredCerts = 0;

      for (const c of certificates) {
        if (c.isExpired) expiredCerts++;
        else if (c.daysRemaining <= 14) {
          expiringSoon++;
          validCerts++;
        } else {
          validCerts++;
        }
      }

      return {
        certbotInstalled,
        nginxInstalled,
        autoRenewActive,
        certificates,
        domains,
        stats: {
          totalCerts: certificates.length,
          validCerts,
          expiringSoon,
          expiredCerts,
          totalDomains: domains.length,
          securedDomains: domains.filter((d) => d.hasSsl).length
        }
      };
    } catch (err) {
      console.error('getSslInfo error:', err);
      throw err;
    }
  }

  async issueCertificate({ domain, email, forceRedirect = true }) {
    if (!sshManager.isConnected || !sshManager.conn) {
      throw new Error('VPS is not connected');
    }

    const cleanDomain = String(domain || '').trim().toLowerCase();
    if (!cleanDomain || !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(cleanDomain)) {
      throw new Error('Invalid domain name. Please enter a valid fully qualified domain name (e.g. example.com or app.example.com).');
    }

    const cleanEmail = String(email || '').trim().toLowerCase();
    let emailFlag = '';
    if (cleanEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      emailFlag = `--email ${cleanEmail}`;
    } else {
      emailFlag = `--register-unsafely-without-email`;
    }

    const redirectFlag = forceRedirect ? '--redirect' : '--no-redirect';

    // 1. Ensure ports 80 and 443 are open in UFW if UFW is active
    // 2. Run certbot with nginx plugin
    // 3. Test and reload nginx
    const script = `
      command -v certbot >/dev/null 2>&1 || {
        echo "INSTALLING_CERTBOT"
        apt-get update -y && apt-get install -y certbot python3-certbot-nginx
      }

      ufw allow 80/tcp comment 'Nginx HTTP Web' 2>/dev/null || true
      ufw allow 443/tcp comment 'Nginx HTTPS SSL' 2>/dev/null || true

      certbot --nginx -d ${cleanDomain} ${emailFlag} --agree-tos --non-interactive ${redirectFlag} --keep-until-expiring
      certbot install --cert-name ${cleanDomain} --nginx ${redirectFlag} --non-interactive 2>/dev/null || true

      nginx -t && (systemctl reload nginx || nginx -s reload)
    `;

    const res = await sshManager.executeSudoScript(script, { timeoutMs: 90000 });
    if (res.code !== 0) {
      const errOut = (res.stderr || res.stdout || '').trim();
      throw new Error(errOut || 'Certbot failed to issue SSL certificate. Ensure DNS is pointed to this VPS IP.');
    }

    return {
      success: true,
      domain: cleanDomain,
      message: `SSL certificate successfully provisioned and HTTPS enabled for ${cleanDomain}!`,
      stdout: res.stdout
    };
  }

  async renewCertificate(certName = null) {
    if (!sshManager.isConnected || !sshManager.conn) {
      throw new Error('VPS is not connected');
    }

    let cmd = 'certbot renew';
    if (certName) {
      const cleanName = String(certName).replace(/[^a-zA-Z0-9.-]/g, '');
      cmd = `certbot renew --cert-name ${cleanName}`;
    }

    const script = `
      ${cmd}
      nginx -t && (systemctl reload nginx || nginx -s reload)
    `;

    const res = await sshManager.executeSudoScript(script, { timeoutMs: 60000 });
    if (res.code !== 0) {
      throw new Error(res.stderr || res.stdout || 'Failed to renew SSL certificates.');
    }

    return {
      success: true,
      message: certName ? `Certificate "${certName}" renewed successfully.` : 'All SSL certificates renewed.',
      stdout: res.stdout
    };
  }

  async installCertbot() {
    if (!sshManager.isConnected || !sshManager.conn) {
      throw new Error('VPS is not connected');
    }

    const script = `
      apt-get update -y && apt-get install -y certbot python3-certbot-nginx
      systemctl enable --now certbot.timer 2>/dev/null || true
    `;

    const res = await sshManager.executeSudoScript(script, { timeoutMs: 120000 });
    if (res.code !== 0) {
      throw new Error(res.stderr || res.stdout || 'Failed to install Certbot.');
    }

    return {
      success: true,
      message: 'Certbot and Nginx SSL plugin installed successfully!'
    };
  }

  async testDomainDns(domain) {
    if (!sshManager.isConnected || !sshManager.conn) {
      throw new Error('VPS is not connected');
    }

    const cleanDomain = String(domain || '').trim().toLowerCase();
    if (!cleanDomain || !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(cleanDomain)) {
      throw new Error('Invalid domain name.');
    }

    // Dry-run check with certbot to see if ACME challenge passes without writing certs
    const script = `
      certbot certonly --dry-run --nginx -d ${cleanDomain} --register-unsafely-without-email --agree-tos --non-interactive
    `;

    const res = await sshManager.executeSudoScript(script, { timeoutMs: 45000 });
    return {
      success: res.code === 0,
      passed: res.code === 0,
      output: (res.stdout || res.stderr || '').trim()
    };
  }

  async deleteCertificate(certName) {
    if (!sshManager.isConnected || !sshManager.conn) {
      throw new Error('VPS is not connected');
    }

    const cleanName = String(certName || '').trim().toLowerCase();
    if (!cleanName || !/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(cleanName)) {
      throw new Error('Invalid certificate name');
    }

    // 1. Back up any Nginx configs that reference this cert in live directory
    // 2. Safely comment out the ssl_certificate directives so Nginx doesn't break
    // 3. Delete cert from Certbot
    // 4. Test and reload Nginx
    const script = `
      for f in $(grep -rl "live/${cleanName}/" /etc/nginx/ 2>/dev/null); do
        cp "$f" "$f.bak-ssl" 2>/dev/null || true
        # Comment out lines referencing this deleted cert
        sed -i -E "s|([^#]*ssl_certificate.*live/${cleanName}/.*)|# \\1|g" "$f" 2>/dev/null || true
        sed -i -E "s|([^#]*listen.*443.*ssl.*)|# \\1|g" "$f" 2>/dev/null || true
      done

      certbot delete --cert-name "${cleanName}" --non-interactive 2>&1

      if nginx -t >/dev/null 2>&1; then
        (systemctl reload nginx || nginx -s reload) 2>/dev/null || true
        rm -f /etc/nginx/*.bak-ssl /etc/nginx/*/*.bak-ssl 2>/dev/null || true
      else
        # Roll back if test failed
        for f in $(find /etc/nginx/ -name "*.bak-ssl" 2>/dev/null); do
          orig="\${f%.bak-ssl}"
          cp "$f" "$orig" 2>/dev/null || true
          rm -f "$f" 2>/dev/null || true
        done
        (systemctl reload nginx || nginx -s reload) 2>/dev/null || true
      fi
    `;

    const res = await sshManager.executeSudoScript(script, { timeoutMs: 60000 });
    return {
      success: true,
      message: `SSL certificate for "${cleanName}" deleted successfully.`,
      stdout: res.stdout
    };
  }

  async deleteHostDomain(domain) {
    if (!sshManager.isConnected || !sshManager.conn) {
      throw new Error('VPS is not connected');
    }

    const cleanDomain = String(domain || '').trim().toLowerCase();
    if (!cleanDomain || !/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(cleanDomain)) {
      throw new Error('Invalid domain name');
    }

    const script = `
      TMP_BAK="/tmp/nginx_domain_del_$$"
      mkdir -p "$TMP_BAK"

      FOUND_FILES=$(grep -rlE "server_name\\s+([^;]*\\s)?${cleanDomain}(\\s|;)" /etc/nginx/sites-available/ /etc/nginx/sites-enabled/ /etc/nginx/conf.d/ 2>/dev/null || true)

      for loc in /etc/nginx/sites-available /etc/nginx/sites-enabled /etc/nginx/conf.d; do
        if [ -e "$loc/${cleanDomain}" ]; then
          FOUND_FILES="$FOUND_FILES $loc/${cleanDomain}"
        fi
        if [ -e "$loc/${cleanDomain}.conf" ]; then
          FOUND_FILES="$FOUND_FILES $loc/${cleanDomain}.conf"
        fi
      done

      FILES=$(echo "$FOUND_FILES" | tr ' ' '\\n' | sort -u | grep -v '^$')

      if [ -n "$FILES" ]; then
        for f in $FILES; do
          if [ -f "$f" ] || [ -L "$f" ]; then
            cp -P "$f" "$TMP_BAK/$(basename "$f")" 2>/dev/null || true
            rm -f "$f"
          fi
        done
      fi

      certbot delete --cert-name "${cleanDomain}" --non-interactive 2>/dev/null || true

      if nginx -t >/dev/null 2>&1; then
        (systemctl reload nginx || nginx -s reload) 2>/dev/null || true
        rm -rf "$TMP_BAK"
        echo "SUCCESS"
      else
        if [ -d "$TMP_BAK" ]; then
          for b in "$TMP_BAK"/*; do
            [ -f "$b" ] || [ -L "$b" ] || continue
            fname=$(basename "$b")
            for loc in /etc/nginx/sites-available /etc/nginx/sites-enabled /etc/nginx/conf.d; do
              cp -P "$b" "$loc/$fname" 2>/dev/null || true
            done
          done
          rm -rf "$TMP_BAK"
        fi
        (systemctl reload nginx || nginx -s reload) 2>/dev/null || true
        echo "FAILED_ROLLBACK"
        exit 1
      fi
    `;

    const res = await sshManager.executeSudoScript(script, { timeoutMs: 60000 });
    if (res.code !== 0 || res.stdout.includes('FAILED_ROLLBACK')) {
      throw new Error(res.stderr || res.stdout || `Failed to remove domain "${cleanDomain}": Nginx syntax check failed.`);
    }

    return {
      success: true,
      domain: cleanDomain,
      message: `Domain configuration for "${cleanDomain}" removed and Nginx reloaded successfully.`,
      stdout: res.stdout
    };
  }

  async mapDomainToPort({ appName, port, domains, enableSsl = true }) {
    if (!sshManager.isConnected || !sshManager.conn) {
      throw new Error('VPS is not connected');
    }

    const cleanName = String(appName || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanName) throw new Error('Invalid application or configuration name');

    const portNum = parseInt(port, 10);
    if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
      throw new Error('Invalid target port number (must be between 1 and 65535)');
    }

    // Clean and validate all domain names
    const domainList = (Array.isArray(domains) ? domains : String(domains || '').split(/[\s,]+/))
      .map((d) => String(d || '').trim().toLowerCase())
      .filter(Boolean);

    if (domainList.length === 0) {
      throw new Error('Please provide at least one valid domain name');
    }

    for (const d of domainList) {
      if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(d)) {
        throw new Error(`Domain "${d}" is invalid. Please enter a valid fully qualified domain (e.g. sub.domain.com).`);
      }
    }

    const serverNames = domainList.join(' ');
    const avail = `/etc/nginx/sites-available/${cleanName}`;
    const enabled = `/etc/nginx/sites-enabled/${cleanName}`;

    const makeConf = (certName) => {
      if (certName) {
        return `server {
    listen 80;
    server_name ${serverNames};
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name ${serverNames};
    client_max_body_size 50m;

    ssl_certificate /etc/letsencrypt/live/${certName}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/${certName}/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;

    location / {
        proxy_pass http://127.0.0.1:${portNum};
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
`;
      }
      return `server {
    listen 80;
    server_name ${serverNames};
    client_max_body_size 50m;

    location / {
        proxy_pass http://127.0.0.1:${portNum};
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
`;
    };

    // Check if an existing cert covers any of the domains
    const checkScript = `
for d in ${domainList.join(' ')}; do
  if [ -f "/etc/letsencrypt/live/$d/fullchain.pem" ]; then
    echo "$d"
    exit 0
  fi
done
for c in /etc/letsencrypt/live/*; do
  if [ -d "$c" ] && [ -f "$c/fullchain.pem" ]; then
    cname="$(basename "$c")"
    for d in ${domainList.join(' ')}; do
      if openssl x509 -in "$c/fullchain.pem" -text -noout 2>/dev/null | grep -q "DNS:$d"; then
        echo "$cname"
        exit 0
      fi
    done
  fi
done
echo "NONE"
`;
    const checkRes = await sshManager.executeSudoScript(checkScript);
    let existingCert = (checkRes.stdout || '').trim().split('\n').pop();
    if (existingCert === 'NONE') existingCert = '';

    // Step 1 & 2 & 3: Write initial config & enable in Nginx
    const initialConf = makeConf(existingCert);
    const b64Initial = Buffer.from(initialConf).toString('base64');

    const applyScript = `
command -v nginx >/dev/null 2>&1 || { echo "NO_NGINX"; exit 1; }
mkdir -p /etc/nginx/sites-available /etc/nginx/sites-enabled
printf %s '${b64Initial}' | base64 -d > "${avail}"
ln -sf "${avail}" "${enabled}"

if nginx -t >/tmp/nginx_map_err.log 2>&1; then
  (systemctl reload nginx || nginx -s reload)
  echo "NGINX_OK"
else
  cat /tmp/nginx_map_err.log
  echo "NGINX_FAIL"
  exit 1
fi
`;
    const applyRes = await sshManager.executeSudoScript(applyScript);
    if (applyRes.code !== 0 || !applyRes.stdout.includes('NGINX_OK')) {
      throw new Error(`Nginx test failed: ${applyRes.stderr || applyRes.stdout}`);
    }

    let sslActivated = Boolean(existingCert);
    let sslMessage = existingCert ? `Using existing SSL certificate "${existingCert}".` : '';

    // Step 4: If enableSsl is requested, run Certbot expand
    if (enableSsl) {
      const certbotFlags = domainList.map((d) => `-d ${d}`).join(' ');
      const certScript = `
ufw allow 80/tcp comment 'Nginx HTTP Web' 2>/dev/null || true
ufw allow 443/tcp comment 'Nginx HTTPS SSL' 2>/dev/null || true

command -v certbot >/dev/null 2>&1 || {
  apt-get update -y && apt-get install -y certbot python3-certbot-nginx
}

certbot certonly --nginx --expand --non-interactive --agree-tos --register-unsafely-without-email ${certbotFlags}
`;
      const certRes = await sshManager.executeSudoScript(certScript, { timeoutMs: 120000 });
      if (certRes.code === 0) {
        const reCheck = await sshManager.executeSudoScript(checkScript);
        const certName = (reCheck.stdout || '').trim().split('\n').pop();
        if (certName && certName !== 'NONE') {
          const finalConf = makeConf(certName);
          const finalB64 = Buffer.from(finalConf).toString('base64');
          await sshManager.executeSudoScript(`
printf %s '${finalB64}' | base64 -d > "${avail}"
nginx -t && (systemctl reload nginx || nginx -s reload)
`);
          sslActivated = true;
          sslMessage = `Let's Encrypt SSL certificate provisioned and active for all domains!`;
        }
      } else {
        sslMessage = `Nginx active on HTTP. (Note: Let's Encrypt SSL will be enabled once DNS points to this VPS: ${(certRes.stderr || certRes.stdout).slice(-120)})`;
      }
    }

    return {
      success: true,
      appName: cleanName,
      port: portNum,
      domains: domainList,
      hasSsl: sslActivated,
      message: `Domains successfully routed: ${domainList.join(', ')} → localhost:${portNum}. ${sslMessage}`
    };
  }

  async getAppDomains(appName) {
    if (!sshManager.isConnected || !sshManager.conn) {
      return { domains: [], hasSsl: false };
    }
    const cleanName = String(appName || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
    const script = `
if [ -f "/etc/nginx/sites-available/${cleanName}" ]; then
  cat "/etc/nginx/sites-available/${cleanName}"
else
  echo "NOT_FOUND"
fi
`;
    const res = await sshManager.executeSudoScript(script);
    if (!res.stdout || res.stdout.includes('NOT_FOUND')) {
      return { domains: [], hasSsl: false };
    }
    const content = res.stdout;
    const domains = parseNginxDomains(content);
    const hasSsl = content.includes('ssl_certificate') && content.includes('443');
    return { domains, hasSsl };
  }
}

export const sslManager = new SSLManager();

