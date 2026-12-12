// The address of a published exercise can travel across browsers. The private
// session, fragment and any other query data only belong to the originating tab.
export function practiceTaskId(destination: string) {
  const path = destination.split(/[?#]/, 1)[0];
  return /^\/practice\/([A-Za-z0-9_-]{1,160})\/?$/.exec(path)?.[1];
}

export function verificationDestination(returnTo: string) {
  const id = practiceTaskId(returnTo);
  if (id) return "/practice/" + id;
  return /^\/practice(?:[/?#]|$)/i.test(returnTo) ? "/" : returnTo;
}
