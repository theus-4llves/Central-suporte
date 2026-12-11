
// CONEXÃO COM SUPABASE
const SUPABASE_URL = "https://whypuwuefrmlvjbiztgz.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_lHzTnELE7rOHySZi275mfw_L6FPisnO";

const configured = SUPABASE_URL.startsWith("https://") && !SUPABASE_URL.includes("COLE_AQUI");
const db = configured ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

const $ = (id) => document.getElementById(id);
let refreshTimer = null;

function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 3200);
}

function show(id) { $(id).classList.remove("hidden"); }
function hide(id) { $(id).classList.add("hidden"); }

function cleanPhone(value) {
  return value.replace(/[^\d+]/g, "").trim();
}

function statusLabel(status) {
  return ({
    waiting: "Em espera",
    active: "Em andamento",
    done: "Concluído",
    cancelled: "Cancelado"
  })[status] || status;
}

// CADASTRO DE SOLICITAÇÕES
$("request-form").addEventListener("submit", async (e) => {
  e.preventDefault();

  if (!db) {
    toast("O site ainda precisa ser conectado ao banco de dados.");
    return;
  }

  const phone = cleanPhone($("phone").value);
  const reason = $("reason").value.trim();

  if (phone.replace(/\D/g, "").length < 10) {
    toast("Confira o número de WhatsApp.");
    return;
  }

  if (reason.length < 5) {
    toast("Explique um pouco melhor o motivo.");
    return;
  }

  const button = e.submitter;
  button.disabled = true;
  button.textContent = "ENVIANDO...";

  const { data, error } = await db
    .from("support_requests")
    .insert({ phone, reason })
    .select("ticket_code")
    .single();

  button.disabled = false;
  button.innerHTML = 'ENTRAR NA FILA <span>→</span>';

  if (error) {
    toast("Não foi possível registrar. Tente novamente.");
    return;
  }

  $("ticket-number").textContent = data.ticket_code;
  $("receipt-text").textContent =
    "Sua solicitação foi registrada. Guarde o protocolo abaixo.";

  hide("request-panel");
  show("receipt");
  window.scrollTo({ top: 0, behavior: "smooth" });

  $("request-form").reset();
});

$("new-request").addEventListener("click", () => {
  hide("receipt");
  show("request-panel");
});

// ACESSO ADMINISTRATIVO
$("admin-open").addEventListener("click", () => {
  show("admin-login");
  $("admin-login").scrollIntoView({ behavior: "smooth" });
});

$("close-admin").addEventListener("click", () => hide("admin-login"));

$("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();

  if (!db) {
    toast("Configure o banco de dados primeiro.");
    return;
  }

  const { error } = await db.auth.signInWithPassword({
    email: $("email").value,
    password: $("password").value
  });

  if (error) {
    toast("E-mail ou senha inválidos, ou conta não autorizada.");
    return;
  }

  hide("admin-login");
  await loadDashboard();
});

$("logout").addEventListener("click", async () => {
  await db.auth.signOut();
  hide("dashboard");
  show("admin-login");

  if (refreshTimer) clearInterval(refreshTimer);
});

$("refresh").addEventListener("click", loadDashboard);

// VERIFICAR ADMINISTRADOR
async function loadDashboard() {
  const { data: { user } } = await db.auth.getUser();

  if (!user) {
    show("admin-login");
    return;
  }

  const { data: allowed, error: allowErr } = await db
    .from("admins")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (allowErr || !allowed) {
    await db.auth.signOut();
    toast("Esta conta não tem permissão de administrador.");
    return;
  }

  show("dashboard");
  hide("admin-login");

  await renderRequests();

  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = setInterval(renderRequests, 12000);
});

// COLUNAS DO PAINEL
const boardColumns = [
  { status: "waiting", title: "Em espera", icon: "🕒" },
  { status: "active", title: "Em andamento", icon: "⚡" },
  { status: "cancelled", title: "Cancelados", icon: "✕" },
  { status: "done", title: "Concluído", icon: "✓" }
];

// CRIAR CARTÃO DE SOLICITAÇÃO
function requestCard(r) {
  return `
    <article class="request">
      <div class="request-top">
        <strong>Protocolo ${escapeHtml(r.ticket_code)}</strong>
        <span class="status ${escapeHtml(r.status)}">
          ${statusLabel(r.status)}
        </span>
      </div>

      <p>
        <b>WhatsApp:</b> ${escapeHtml(r.phone)}<br>
        <b>Motivo:</b> ${escapeHtml(r.reason)}<br>
        <b>Recebido:</b> ${new Date(r.created_at).toLocaleString("pt-BR")}
      </p>

      <div class="actions">
        ${r.status === "waiting"
          ? `<button class="secondary" onclick="changeStatus('${r.id}','active')">Iniciar atendimento</button>`
          : ""}

        ${r.status === "active"
          ? `<button class="secondary" onclick="changeStatus('${r.id}','done')">Marcar concluído</button>`
          : ""}

        ${r.status !== "cancelled" && r.status !== "done"
          ? `<button class="danger" onclick="changeStatus('${r.id}','cancelled')">Cancelar</button>`
          : ""}
      </div>
    </article>
  `;
}

// CARREGAR FILA
async function renderRequests() {
  const { data, error } = await db
    .from("support_requests")
    .select("*")
    .order("created_at", { ascending: true })
    .limit(300);

  if (error) {
    $("requests-list").innerHTML =
      '<p class="fine">Não foi possível carregar. Verifique as permissões do banco.</p>';
    return;
  }

  const rows = data || [];

  $("total-count").textContent = rows.length;
  $("waiting-count").textContent =
    rows.filter(x => x.status === "waiting").length;
  $("active-count").textContent =
    rows.filter(x => x.status === "active").length;
  $("done-count").textContent =
    rows.filter(x => x.status === "done").length;

  // Separar solicitações por status
  $("requests-list").innerHTML = boardColumns.map(column => {
    const columnRows = rows.filter(r => r.status === column.status);

    return `
      <section class="kanban-column ${column.status}">
        <div class="kanban-heading">
          <div class="kanban-title">
            <span class="kanban-icon">${column.icon}</span>
            <h3>${column.title}</h3>
          </div>
          <span class="kanban-count">${columnRows.length}</span>
        </div>

        <div class="kanban-cards">
          ${columnRows.length
            ? columnRows.map(requestCard).join("")
            : '<p class="column-empty">Nenhuma solicitação aqui.</p>'}
        </div>
      </section>
    `;
  }).join("");
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

// INICIAR E FINALIZAR ATENDIMENTO
window.changeStatus = async (id, status) => {
  const whatsappWindow = status === "active"
    ? window.open("about:blank", "_blank")
    : null;

  const { data: request, error: fetchError } = await db
    .from("support_requests")
    .select("phone")
    .eq("id", id)
    .single();

  if (fetchError || !request) {
    if (whatsappWindow) whatsappWindow.close();
    toast("Não foi possível localizar o telefone.");
    return;
  }

  const { error } = await db
    .from("support_requests")
    .update({
      status: status,
      updated_at: new Date().toISOString()
    })
    .eq("id", id);

  if (error) {
    if (whatsappWindow) whatsappWindow.close();
    toast("Não foi possível atualizar o atendimento.");
    return;
  }

  if (status === "active") {
    let phone = String(request.phone).replace(/\D/g, "");

    if (phone.length === 10 || phone.length === 11) {
      phone = "55" + phone;
    }

    if (phone.length < 12 || phone.length > 13) {
      if (whatsappWindow) whatsappWindow.close();
      toast("Número inválido. Confira o telefone cadastrado.");
      await renderRequests();
      return;
    }

    const whatsappUrl = "https://wa.me/" + phone;

    if (whatsappWindow) {
      whatsappWindow.location.href = whatsappUrl;
    } else {
      toast("Pop-up bloqueado. Permita pop-ups para abrir o WhatsApp.");
    }
  }

  toast("Status atualizado.");
  await renderRequests();
};

// VERIFICAR SESSÃO
(async () => {
  if (!configured) {
    console.warn("Configure SUPABASE_URL e SUPABASE_ANON_KEY em app.js.");
    return;
  }

  const { data: { session } } = await db.auth.getSession();

  if (session) {
    await loadDashboard();
  }
})();
