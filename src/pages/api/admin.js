export const prerender = false;
import { env } from "cloudflare:workers";

function autorizado(request) {
  const cfEmail = request.headers.get("Cf-Access-Authenticated-User-Email");
  const pass = request.headers.get("X-Admin-Password");
  return Boolean(cfEmail || (env.ADMIN_PASSWORD && pass === env.ADMIN_PASSWORD));
}

async function sha1Hex(texto) {
  const buf = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function GET({ request }) {
  if (!autorizado(request)) return Response.json({ erro: "Não autorizado" }, { status: 401 });

  const [noticias, atividades, galeria, candidaturas] = await Promise.all([
    env.DB.prepare("SELECT * FROM noticias ORDER BY id DESC LIMIT 30").all(),
    env.DB.prepare("SELECT * FROM atividades ORDER BY data_evento ASC LIMIT 30").all(),
    env.DB.prepare("SELECT * FROM galeria ORDER BY id DESC LIMIT 40").all(),
    env.DB.prepare("SELECT * FROM candidaturas ORDER BY id DESC LIMIT 50").all(),
  ]);

  return Response.json({
    noticias: noticias.results,
    atividades: atividades.results,
    galeria: galeria.results,
    candidaturas: candidaturas.results,
    cloudinaryAtivo: Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET),
  });
}

export async function POST({ request, url }) {
  if (!autorizado(request)) return Response.json({ erro: "Não autorizado" }, { status: 401 });

  const tipo = url.searchParams.get("tipo");

  // Upload direto para Cloudinary (quando configurado)
  if (tipo === "upload") {
    if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
      return Response.json({ erro: "Cloudinary ainda não configurado nas variáveis da Cloudflare." }, { status: 400 });
    }
    const form = await request.formData();
    const file = form.get("file");
    if (!file) return Response.json({ erro: "Ficheiro em falta." }, { status: 400 });

    const timestamp = Math.floor(Date.now() / 1000).toString();
    const folder = "agrupamento46";
    const signature = await sha1Hex(`folder=${folder}&timestamp=${timestamp}${env.CLOUDINARY_API_SECRET}`);

    const body = new FormData();
    body.append("file", file);
    body.append("api_key", env.CLOUDINARY_API_KEY);
    body.append("timestamp", timestamp);
    body.append("folder", folder);
    body.append("signature", signature);

    const res = await fetch(`https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/image/upload`, {
      method: "POST",
      body,
    });
    const data = await res.json();
    if (!res.ok) return Response.json({ erro: data.error?.message || "Erro na Cloudinary." }, { status: 500 });
    return Response.json({ url: data.secure_url });
  }

  const dados = await request.json();

  if (tipo === "noticia") {
    await env.DB.prepare("INSERT INTO noticias (titulo, seccao, conteudo, imagem_url) VALUES (?, ?, ?, ?)")
      .bind(dados.titulo, dados.seccao, dados.conteudo, dados.imagem_url || "")
      .run();
    return Response.json({ ok: true });
  }

  if (tipo === "atividade") {
    await env.DB.prepare("INSERT INTO atividades (titulo, data_evento, local, seccao) VALUES (?, ?, ?, ?)")
      .bind(dados.titulo, dados.data_evento, dados.local, dados.seccao)
      .run();
    return Response.json({ ok: true });
  }

  if (tipo === "galeria") {
    await env.DB.prepare("INSERT INTO galeria (titulo, imagem_url) VALUES (?, ?)")
      .bind(dados.titulo, dados.imagem_url)
      .run();
    return Response.json({ ok: true });
  }

  return Response.json({ erro: "Tipo inválido" }, { status: 400 });
}

export async function DELETE({ request, url }) {
  if (!autorizado(request)) return Response.json({ erro: "Não autorizado" }, { status: 401 });

  const tipo = url.searchParams.get("tipo");
  const id = Number(url.searchParams.get("id"));
  const tabelas = {
    noticia: "noticias",
    atividade: "atividades",
    galeria: "galeria",
    candidatura: "candidaturas",
  };

  const tabela = tabelas[tipo];
  if (!tabela || !id) return Response.json({ erro: "Parâmetros inválidos" }, { status: 400 });

  await env.DB.prepare(`DELETE FROM ${tabela} WHERE id = ?`).bind(id).run();
  return Response.json({ ok: true });
}
