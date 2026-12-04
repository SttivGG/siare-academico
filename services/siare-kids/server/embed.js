function origin(value) {
  const url = new URL(value);
  if (url.href !== `${url.origin}/`
    || (url.protocol !== 'https:' && !(url.protocol === 'http:'
      && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) {
    throw new Error('Origen de TaskUP inválido.');
  }
  return url;
}

export function createEmbedPolicy(parentOrigin, publicOrigin) {
  if (!parentOrigin && !publicOrigin) return null;
  const parent = origin(parentOrigin);
  const game = origin(publicOrigin);
  if (!/^[a-z][a-z0-9.-]*[a-z0-9]$/.test(game.hostname)
    || parent.hostname === game.hostname || parent.hostname.endsWith(`.${game.hostname}`)) {
    throw new Error('TaskUP requiere un hostname independiente de SIARE.');
  }
  return {
    parent: parent.origin,
    request(host, requestOrigin) {
      const partition = /^k-([a-f0-9]{32})\./.exec(host ?? '')?.[1];
      if (!partition || host !== `k-${partition}.${game.host}`) return null;
      const currentOrigin = `${game.protocol}//${host}`;
      if (requestOrigin !== undefined && requestOrigin !== currentOrigin) return null;
      const webSocket = `${game.protocol === 'https:' ? 'wss' : 'ws'}://${host}`;
      return { partition, webSocket };
    }
  };
}

export function scopedHandle(handle, partition) {
  return partition ? `${partition}:${handle}` : handle;
}
