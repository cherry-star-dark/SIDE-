import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response(405, { error: "Método no permitido." });

  const authorization = req.headers.get("Authorization");
  if (!authorization) return response(401, { error: "Inicia sesión en SIDE." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  let anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!anonKey) {
    try {
      const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
      anonKey = keys.default || Object.values(keys)[0] || null;
    } catch { anonKey = null; }
  }
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const fromEmail = Deno.env.get("SIDE_FROM_EMAIL");
  const publicUrl = Deno.env.get("SIDE_PUBLIC_URL");

  if (!supabaseUrl || !anonKey) return response(500, { error: "La función de correo no tiene configuración de Supabase." });
  if (!resendKey || !fromEmail) {
    return response(503, {
      error: "El servicio de correo todavía no está configurado. La invitación quedó creada y puedes copiar el código para entregarlo manualmente.",
      code: "MAIL_PROVIDER_NOT_CONFIGURED",
    });
  }

  try {
    const { inviteId, activationCode } = await req.json();
    if (typeof inviteId !== "string" || typeof activationCode !== "string" || !activationCode.trim()) {
      return response(400, { error: "Faltan los datos de la invitación." });
    }

    const supabase = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userResult, error: userError } = await supabase.auth.getUser();
    if (userError || !userResult.user) return response(401, { error: "La sesión de SIDE no es válida." });

    const { data: invitation, error: validationError } = await supabase.rpc(
      "side_27_validate_department_invite_for_send",
      { p_invite_id: inviteId, p_activation_code: activationCode },
    );
    if (validationError || !invitation) {
      return response(403, { error: validationError?.message || "No se pudo validar la invitación." });
    }

    let appLink = "";
    if (publicUrl) {
      const parsedUrl = new URL(publicUrl);
      if (parsedUrl.protocol !== "https:" && parsedUrl.hostname !== "localhost") {
        return response(500, { error: "SIDE_PUBLIC_URL debe usar HTTPS." });
      }
      appLink = `${publicUrl.replace(/\/$/, "")}/?side_department_invite=${encodeURIComponent(activationCode)}`;
    }
    const appLinkHtml = appLink
      ? `<p><a href="${escapeHtml(appLink)}" style="display:inline-block;background:#087e9b;color:#fff;text-decoration:none;padding:12px 18px;border-radius:8px;font-weight:700">Abrir SIDE</a></p>`
      : `<p>Abre la aplicación SIDE e ingresa el código en el apartado de activación de invitaciones.</p>`;
    const subject = `Invitación a SIDE · ${invitation.organization_name}`;
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;color:#172b49">
        <div style="background:#0b1020;padding:24px 30px;border-radius:14px 14px 0 0;color:#fff">
          <div style="font-size:28px;font-weight:700;letter-spacing:2px">SIDE</div>
          <div style="color:#aab6cc;margin-top:6px">Sistema de inteligencia empresarial</div>
        </div>
        <div style="border:1px solid #dbe3ee;border-top:0;padding:28px 30px;border-radius:0 0 14px 14px">
          <h2 style="margin:0 0 12px">Tienes una invitación</h2>
          <p>Has sido invitado a colaborar en <strong>${escapeHtml(invitation.organization_name)}</strong>, dentro del departamento <strong>${escapeHtml(invitation.department_name)}</strong>.</p>
          <p>Perfil asignado: <strong>${escapeHtml(invitation.department_role)}</strong>.</p>
          <div style="background:#f2f7fb;border:1px solid #d7e4f1;border-radius:10px;padding:18px;margin:22px 0">
            <div style="font-size:12px;color:#63748a;font-weight:700">CÓDIGO DE ACTIVACIÓN</div>
            <div style="font-family:monospace;font-size:23px;font-weight:700;letter-spacing:1px;margin-top:8px">${escapeHtml(activationCode)}</div>
          </div>
          <p>Inicia sesión en SIDE con este correo y registra el código en el apartado de departamentos. El código es de un solo uso y vence el ${new Date(invitation.expires_at).toLocaleString("es-MX")}.</p>
          ${appLinkHtml}
          <p style="font-size:12px;color:#63748a">Si no esperabas esta invitación, puedes ignorar este mensaje. No compartas el código con otras personas.</p>
        </div>
      </div>`;

    const resendResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: fromEmail, to: [invitation.email], subject, html }),
    });
    const resendBody = await resendResponse.json().catch(() => ({}));
    if (!resendResponse.ok) {
      const reason = String(resendBody?.message || resendResponse.statusText || "El proveedor rechazó el envío.");
      await supabase.rpc("side_27_mark_department_invite_failed", { p_invite_id: inviteId, p_error: reason });
      return response(502, { error: "El proveedor de correo rechazó el envío.", details: reason });
    }

    const { error: markError } = await supabase.rpc("side_27_mark_department_invite_sent", {
      p_invite_id: inviteId,
      p_provider: "resend",
      p_provider_message_id: resendBody?.id || null,
    });
    if (markError) return response(500, { error: "El correo se envió, pero no se pudo registrar el envío en SIDE. Contacta al Super Admin." });

    return response(200, { sent: true, provider: "resend", messageId: resendBody?.id || null });
  } catch (error) {
    return response(500, { error: error instanceof Error ? error.message : "No se pudo enviar la invitación." });
  }
});

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char] || char));
}
