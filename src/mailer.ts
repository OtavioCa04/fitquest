type Mail = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

// Envia pelo Resend (https://resend.com) quando RESEND_API_KEY esta configurada.
// Sem a chave (desenvolvimento), o email so e impresso no log do servidor.
export async function sendMail(mail: Mail) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.log(`[email nao enviado: RESEND_API_KEY ausente] Para: ${mail.to} | ${mail.subject}\n${mail.text}`);
    return;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.MAIL_FROM || "FitQuest <onboarding@resend.dev>",
      to: [mail.to],
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    }),
  });

  if (!response.ok) {
    throw new Error(`Falha ao enviar email (${response.status}): ${await response.text()}`);
  }
}

// Endereco publico do app, usado nos links dos emails. Nunca usar o Host da requisicao:
// ele pode ser forjado e mandaria o link de redefinicao para um dominio de terceiros.
export function appUrl() {
  return (process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, "");
}
