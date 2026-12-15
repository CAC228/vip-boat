import { assetLibrary } from "@/lib/admin-assets";
import { fleetOrderPanel, submitFleetOrder } from "@/lib/admin-fleet-order";
import { chatPanel, submitChatPrompt } from "@/lib/admin-chat";
import { chatSocketPolicy } from "@/lib/chat-ticket";
import { seoPanel, saveSeoForm } from "@/lib/admin-seo";
import { authorize, changePassword, sameOrigin } from "@/lib/admin-auth";
import { retryDelivery } from "@/lib/store";
import { isResource, lead, change, Problem, problem, version } from "@/lib/management";
import { escape } from "@/lib/admin-layout";
import { editorValidation, parseFields } from "@/lib/admin-fields";
import { headers, link, page, url } from "@/lib/admin-page";
import { passwordPage, render } from "@/lib/admin-resource";
import { readUrlEncoded } from "@/lib/urlencoded";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const password = params.get("section") === "password";
  const denied = await authorize(request, password);
  if (denied) return denied;
  try {
    if (params.get("section") === "chat") {
      const current = await chatPanel(params);
      return page("chat", current.title, current.body, 200, "", { socketOrigin: chatSocketPolicy(request), editing: params.has("prompt") });
    }
    if (params.get("section") === "fleet-order") return page("fleet-order", "Порядок судов", await fleetOrderPanel(params));
    if (params.get("section") === "seo") {
      const panel = await seoPanel(params);
      return page("seo", panel.title, panel.html, panel.status, "", { editing: params.has("path") || params.has("robots") });
    }
    if (!password && request.headers.get("X-Asset-Page") === "1") return new Response(await assetLibrary(params), { headers });
    return password ? await passwordPage() : await render(params);
  } catch (error) {
    const f = problem(error);
    return page("enquiries", "Не удалось открыть", escape(f.message), f.status);
  }
}
export async function POST(request: Request) {
  const password = new URL(request.url).searchParams.get("section") === "password";
  const denied = await authorize(request, password);
  if (denied) return denied;
  if (!sameOrigin(request)) return new Response(null, { status: 403, headers });
  const params = new URL(request.url).searchParams;
  if (params.get("section") === "chat" && params.get("prompt") === "1") {
    try {
      const location = await submitChatPrompt(request);
      return new Response(null, { status: 303, headers: { ...headers, Location: location } });
    } catch (error) {
      const f = problem(error);
      const current = await chatPanel(params, f.message);
      return page("chat", current.title, current.body, f.status, "", { editing: true });
    }
  }
  if (params.get("section") === "fleet-order") {
    try {
      const location = await submitFleetOrder(request, params);
      return new Response(null, { status: 303, headers: { ...headers, Location: location } });
    } catch (error) {
      const f = problem(error);
      return page("fleet-order", "Порядок судов", '<p class="error" role="alert">' + escape(f.message) + '</p>' + await fleetOrderPanel(params).catch(() => ""), f.status);
    }
  }
  if (params.get("section") === "seo") {
    try {
      const result = await saveSeoForm(request, params);
      if (result instanceof URL) return new Response(null, { status: 303, headers: { ...headers, Location: result.pathname + result.search } });
      return page("seo", result.title, result.html, result.status, "", { editing: true });
    } catch (error) { const f = problem(error); return page("seo", "SEO страниц", escape(f.message), f.status); }
  }
  if (password) {
    try {
      const form = await readUrlEncoded(request, 4096);
      if (!form) throw new Problem(400, "Проверьте форму смены пароля.");
      await changePassword(form.get("currentPassword") ?? "", form.get("newPassword") ?? "", form.get("confirmation") ?? "", form.get("setupCode") ?? "");
      return page("password", "Пароль изменён", '<p class="saved" role="status">Новый пароль сохранён.</p>' + link("/admin", "Войти с новым паролем", "primary"));
    } catch (error) {
      const failure = problem(error);
      if (failure.status >= 500) return page("password", "Не удалось изменить пароль", escape(failure.message), failure.status);
      return passwordPage(failure);
    }
  }
  const form = await readUrlEncoded(request, 256 * 1024);
  const group = form?.get("resource") ?? "";
  if (!form || !isResource(group))
    return page("enquiries", "Проверьте форму", "Откройте раздел панели и повторите сохранение.", 400);
  const id = form.get("id") || undefined,
    create = form.get("create") === "1";
  const query = new URLSearchParams({
    section: group,
    ...(id ? { id } : {}),
    ...(create ? { new: "1" } : {}),
  });
  try {
    if (group === "enquiries" && id && form.get("retry") === "1") {
      await lead(id);
      await retryDelivery(id);
      return new Response(null, {
        status: 303,
        headers: { ...headers, Location: url(group, { id, saved: "1" }) },
      });
    }
    const patch =
      group === "enquiries"
        ? { status: form.get("status"), note: form.get("note") }
        : parseFields(group, form);
    const result = await change(group, id, patch, version(form.get("revision")), create, true);
    const next = id || ("slug" in result ? result.slug : "");
    return new Response(null, {
      status: 303,
      headers: { ...headers, Location: url(group, { saved: "1", ...(next ? { id: next } : {}) }) },
    });
  } catch (error) {
    const invalid = editorValidation(group, error);
    const f = invalid ? new Problem(422, invalid.message) : problem(error);
    try {
      return await render(query, form, f, invalid);
    } catch {
      return page(group, "Не удалось сохранить", escape(f.message), f.status);
    }
  }
}
