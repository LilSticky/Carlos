/** The web-app's own address from the URL of one of its doors ("https://site/door/members" -> "https://site"). */
export function webOrigin(doorUrl: string): string | null {
  if (!/\/door\/[a-z]+\/?$/.test(doorUrl)) return null;
  try {
    return new URL(doorUrl).origin;
  } catch {
    return null;
  }
}
