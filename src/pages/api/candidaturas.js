export const prerender = false;
import { env } from "cloudflare:workers";

export async function POST({ request }) {
  try {
    const { nome, idade, email, telefone, mensagem } = await request.json();
    if (!nome || !idade || !email) {
      return Response.json({ erro: "Preenche nome, idade e email." }, { status: 400 });
    }

    await env.DB.prepare(
      "INSERT INTO candidaturas (nome, idade, email, telefone, mensagem) VALUES (?, ?, ?, ?, ?)"
    )
      .bind(nome.trim(), Number(idade), email.trim(), (telefone || "").trim(), (mensagem || "").trim())
      .run();

    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ erro: "Erro ao gravar candidatura." }, { status: 500 });
  }
}
