function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

export async function sendMagicLinkEmail({
  to,
  name,
  projectName,
  role,
  magicUrl,
  kind = 'signin',
}) {
  const apiKey = process.env.RESEND_API_KEY
  const from = process.env.EMAIL_FROM || "Kelp's Brand Studio <onboarding@resend.dev>"

  const isInvite = kind === 'invite'
  const subject = isInvite
    ? `You're invited to ${projectName} · Kelp's Brand Studio`
    : `Your sign-in link · Kelp's Brand Studio`

  const greeting = name ? `Hi ${name},` : 'Hi there,'
  const intro = isInvite
    ? `You've been invited to collaborate on <strong>${escapeHtml(projectName)}</strong> in Kelp's Brand Studio as a <strong>${escapeHtml(role)}</strong>.`
    : `Use the button below to sign in to Kelp's Brand Studio${projectName ? ` for <strong>${escapeHtml(projectName)}</strong>` : ''}.`
  const expiryNote = isInvite
    ? 'This one-click sign-in link is personal to you and expires in 7 days. Once signed in, you will stay signed in on your device.'
    : 'This one-click sign-in link expires in 30 minutes and can be used once.'

  const text = [
    greeting,
    '',
    isInvite
      ? `You've been invited to ${projectName} in Kelp's Brand Studio as a ${role}.`
      : `Use the link below to sign in to Kelp's Brand Studio.`,
    '',
    magicUrl,
    '',
    expiryNote,
    '',
    '— Kelp',
  ].join('\n')

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:32px 16px;background:#f5f6f3;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111925;line-height:1.55;">
    <div style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #dfe3df;border-radius:16px;padding:32px;">
      <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#5547df;margin-bottom:8px;">Kelp&rsquo;s Brand Studio</div>
      <h1 style="margin:0 0 16px;font-size:24px;line-height:1.2;color:#111925;">${isInvite ? escapeHtml(projectName) : 'Sign in to your workspace'}</h1>
      <p style="margin:0 0 14px;color:#334155;">${escapeHtml(greeting)}</p>
      <p style="margin:0 0 24px;color:#334155;">${intro}</p>
      <p style="margin:0 0 24px;">
        <a href="${escapeHtml(magicUrl)}" style="display:inline-block;background:#5547df;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:9px;">Open Brand Studio &rarr;</a>
      </p>
      <p style="margin:0 0 12px;font-size:13px;color:#536072;">${escapeHtml(expiryNote)}</p>
      <p style="margin:0;font-size:12px;color:#64748b;word-break:break-all;">Or copy and paste this link:<br><a href="${escapeHtml(magicUrl)}" style="color:#493bcc;">${escapeHtml(magicUrl)}</a></p>
    </div>
  </body>
</html>`

  if (!apiKey) {
    console.info(`[Brand Studio] RESEND_API_KEY not set. Magic link for ${to}: ${magicUrl}`)
    return { sent: false, reason: 'RESEND_API_KEY is not configured' }
  }

  try {
    const { Resend } = await import('resend')
    const resend = new Resend(apiKey)
    const { data, error } = await resend.emails.send({
      from,
      to: [to],
      subject,
      html,
      text,
    })
    if (error) {
      console.error('[Brand Studio] Resend error:', error)
      return { sent: false, reason: error.message || 'Email delivery failed' }
    }
    return { sent: true, id: data?.id || null }
  } catch (err) {
    console.error('[Brand Studio] Email send error:', err)
    return { sent: false, reason: err?.message || 'Email delivery failed' }
  }
}
