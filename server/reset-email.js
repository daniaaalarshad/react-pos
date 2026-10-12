export function resetEmailConfig() {
  const { BREVO_API_KEY, RESET_EMAIL_FROM, APP_URL } = process.env;
  if (!BREVO_API_KEY || !RESET_EMAIL_FROM || !APP_URL)
    throw new Error("Reset email is not configured");
  resetEmailSender(RESET_EMAIL_FROM);
  const url = new URL(APP_URL);
  if (
    url.protocol !== "https:" &&
    !(
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(url.hostname)
    )
  )
    throw new Error("Invalid APP_URL");
  return { key: BREVO_API_KEY, from: RESET_EMAIL_FROM, origin: url.origin };
}
export function resetEmailSender(from) {
  const value = from.trim();
  const match = value.match(/^([^<>]+)<([^<>]+)>$/);
  const sender = match
    ? { name: match[1].trim(), email: match[2].trim() }
    : { email: value };
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(sender.email))
    throw new Error("Invalid RESET_EMAIL_FROM");
  return sender;
}
export async function sendResetEmail(email, token, config) {
  const link = `${config.origin}/reset-password#token=${token}`;
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: { "api-key": config.key, "Content-Type": "application/json" },
    body: JSON.stringify({
      sender: resetEmailSender(config.from),
      to: [{ email }],
      subject: "Reset your Gurrai System password",
      textContent: `Use this link to choose a new password:\n\n${link}\n\nThis link expires in 30 minutes and can be used once. If you did not request it, ignore this email.`,
    }),
  });
  if (!response.ok) throw new Error("Email delivery failed");
  const result = await response.json();
  if (typeof result.messageId !== "string" || !result.messageId)
    throw new Error("Email delivery failed");
}
