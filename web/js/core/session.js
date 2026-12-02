"use strict";

function createSessionFetch(prefix) {
  let refreshing;
  const withSessionLock = (operation) => navigator.locks
    ? navigator.locks.request("mockroom-session:" + prefix, operation)
    : operation();

  function refresh() {
    if (!refreshing) {
      refreshing = withSessionLock(() => fetch(prefix + "/refresh", {
        method: "POST",
        headers: { "X-Mockroom-Client": "web" },
      })).finally(() => { refreshing = null; });
    }
    return refreshing;
  }

  return async (url, options, { renew = true } = {}) => {
    const request = () => fetch(url, options);
    if (url === prefix + "/logout") return withSessionLock(request);
    const response = await request();
    if (!renew || response.status !== 401) return response;
    const renewed = await refresh();
    if (!renewed.ok) return renewed.status === 401 ? response : renewed;
    return request();
  };
}
