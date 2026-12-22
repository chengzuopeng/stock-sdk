import { isIP } from 'node:net';
import { getDomain } from 'tldts';

/**
 * 轻量级内存 CookieJar（Node 端会话托管）。
 *
 * 支持按域/路径匹配、`Expires` / `Max-Age` 过期淘汰，以及 `Set-Cookie` 响应头自动解析。
 */
export interface StoredCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expiresAt?: number;
  hostOnly: boolean;
  secure?: boolean;
}

function isIpAddress(host: string): boolean {
  return isIP(host) !== 0 || host.startsWith('[');
}

function pathMatches(path: string, scope: string): boolean {
  return path === scope || path.startsWith(scope.endsWith('/') ? scope : `${scope}/`);
}

function domainMatches(host: string, domain: string): boolean {
  if (host === domain) return true;
  if (isIpAddress(host)) return false;
  return host.endsWith(`.${domain}`);
}

/** 按最终响应 URL 保存会话，隔离公共后缀并保护 Secure Cookie。 */
export class CookieJar {
  private readonly store = new Map<string, StoredCookie>();

  private keyOf(domain: string, path: string, name: string): string {
    return `${domain.toLowerCase()}|${path}|${name}`;
  }

  /**
   * 从目标 URL 和 `Set-Cookie` 头列表中存入 Cookie。
   */
  setFromResponse(url: string, setCookieHeaders: readonly string[]): void {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return;
    }

    for (const raw of setCookieHeaders) {
      const parts = raw
        .split(';')
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length === 0) continue;

      const eqIdx = parts[0].indexOf('=');
      if (eqIdx <= 0) continue;

      const name = parts[0].slice(0, eqIdx).trim();
      const value = parts[0].slice(eqIdx + 1).trim();
      let rawDomainAttr: string | undefined;
      let cookiePath = '/';
      let expiresAt: number | undefined;
      let secure = false;

      for (let i = 1; i < parts.length; i++) {
        const attr = parts[i];
        const idx = attr.indexOf('=');
        const attrName = (idx >= 0 ? attr.slice(0, idx) : attr).trim().toLowerCase();
        const attrVal = idx >= 0 ? attr.slice(idx + 1).trim() : '';

        if (attrName === 'domain' && attrVal) {
          rawDomainAttr = attrVal;
        } else if (attrName === 'path' && attrVal) {
          cookiePath = attrVal;
        } else if (attrName === 'max-age') {
          if (/^-?\d+$/.test(attrVal)) {
            const sec = Number(attrVal);
            if (Number.isFinite(sec)) {
              expiresAt = Date.now() + sec * 1000;
            }
          }
        } else if (attrName === 'expires' && expiresAt === undefined) {
          const ts = Date.parse(attrVal);
          if (Number.isFinite(ts)) {
            expiresAt = ts;
          }
        } else if (attrName === 'secure') {
          secure = true;
        }
      }

      this.storeCookie(parsedUrl, name, value, rawDomainAttr, cookiePath, secure, expiresAt);
    }
  }

  private storeCookie(
    url: URL,
    name: string,
    value: string,
    rawDomain: string | undefined,
    path: string,
    secure: boolean,
    expiresAt?: number
  ): void {
    const https = url.protocol === 'https:';
    if (!https && (secure || url.protocol !== 'http:')) return;
    const host = url.hostname.toLowerCase().replace(/\.+$/, '');
    let domain = host;
    let hostOnly = true;
    if (rawDomain) {
      const candidate = rawDomain.replace(/^\./, '').toLowerCase();
      if (!candidate || candidate.endsWith('.') || !domainMatches(host, candidate)) return;
      // PSL 包含私有托管后缀。IP 或公共后缀仅允许写入当前主机。
      if (isIpAddress(host) || !getDomain(candidate, { allowPrivateDomains: true, extractHostname: false })) {
        if (candidate !== host) return;
      } else {
        domain = candidate;
        hostOnly = false;
      }
    }

    const now = Date.now();
    if (!https) {
      // 删除也必须经过同一检查。Jar 发送时按名称去重，因此还要防止父路径遮蔽。
      for (const existing of this.store.values()) {
        if (!existing.secure || existing.name !== name) continue;
        if (existing.expiresAt !== undefined && existing.expiresAt <= now) continue;
        if (!domainMatches(domain, existing.domain) && !domainMatches(existing.domain, domain)) continue;
        if (pathMatches(path, existing.path) || pathMatches(existing.path, path)) return;
      }
    }

    const key = this.keyOf(domain, path, name);
    if (expiresAt !== undefined && expiresAt <= now) {
      this.store.delete(key);
    } else {
      this.store.set(key, { name, value, domain, path, expiresAt, hostOnly, secure });
    }
  }

  /**
   * 手动写入单条 Cookie（适用于预置会话令牌或测试注入）。
   */
  setCookie(
    url: string,
    name: string,
    value: string,
    options?: number | { maxAgeSeconds?: number; domain?: string; path?: string; secure?: boolean }
  ): void {
    const opts = typeof options === 'number' ? { maxAgeSeconds: options } : (options ?? {});
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return;
    }
    if (!name || /[;=\r\n]/.test(name) || /[;\r\n]/.test(value)) return;
    // 手动 API 接受小数秒，HTTP Max-Age 的整数语法只适用于响应头。
    const ttl = opts.maxAgeSeconds;
    const expiresAt = ttl !== undefined && Number.isFinite(ttl) ? Date.now() + ttl * 1000 : undefined;
    this.storeCookie(parsed, name, value, opts.domain, opts.path || '/', !!opts.secure, expiresAt);
  }

  /**
   * 按目标 URL 组装可发送的 `Cookie` 请求头字符串；无匹配时返回 `undefined`。
   */
  getCookieHeader(url: string, now = Date.now()): string | undefined {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return undefined;
    }
    const host = parsedUrl.hostname.toLowerCase().replace(/\.+$/, '');
    const isSecureReq = parsedUrl.protocol === 'https:';
    if (!isSecureReq && parsedUrl.protocol !== 'http:') return undefined;
    const reqPath = parsedUrl.pathname || '/';
    const matched = new Map<string, StoredCookie>();

    for (const [key, cookie] of this.store.entries()) {
      if (cookie.expiresAt !== undefined && cookie.expiresAt <= now) {
        this.store.delete(key);
        continue;
      }
      if (cookie.secure && !isSecureReq) {
        continue;
      }
      const domainOk = cookie.hostOnly
        ? host === cookie.domain
        : domainMatches(host, cookie.domain);
      if (!domainOk) continue;

      if (!pathMatches(reqPath, cookie.path)) continue;
      if (!cookie.secure && matched.get(cookie.name)?.secure) continue;
      matched.set(cookie.name, cookie);
    }

    if (matched.size === 0) return undefined;
    return [...matched.values()].map(({ name, value }) => `${name}=${value}`).join('; ');
  }

  /**
   * 清理指定域名或全部 Cookie。
   */
  clear(domain?: string): void {
    if (!domain) {
      this.store.clear();
      return;
    }
    const norm = domain.replace(/^\./, '').toLowerCase();
    for (const [key, cookie] of this.store.entries()) {
      if (cookie.domain === norm || cookie.domain.endsWith(`.${norm}`)) {
        this.store.delete(key);
      }
    }
  }

  get size(): number {
    return this.store.size;
  }
}
