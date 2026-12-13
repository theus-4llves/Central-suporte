
// ==========================================
// CENTRAL DE SUPORTE - TH ADM
// ==========================================

// CONEXÃO COM SUPABASE
const SUPABASE_URL = "https://whypuwuefrmlvjbiztgz.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_lHzTnELE7rOHySZi275mfw_L6FPisnO";

const configured =
  SUPABASE_URL.startsWith("https://") &&
  !SUPABASE_URL.includes("COLE_AQUI");

const db = configured
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

const $ = (id) => document.getElementById(id);

let refreshTimer = null;
let selectedStatus = null;

// CONTROLE DA FILA
let queueTimer = null;
let currentTicketCode = null;

// ==========================================
// FUNÇÕES GERAIS
// ==========================================

function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.remove("hidden");

  setTimeout(() => el.classList.add("hidden"), 3200);
}

function show(id) {
  $(id).classList.remove("hidden");
}

function hide(id) {
  $(id).classList.add("hidden");
}

function cleanPhone(value) {
  return value.replace(/[^\d+]/g, "").trim();
}

function statusLabel(status) {
  return ({
    waiting: "Aguardando",
    active: "Em andamento",
    done: "Concluído",
    cancelled: "Cancelado"
  })[status] || status;
}

function localDateKey(date) {
  const d = new Date(date);

  if (Number.isNaN(d.getTime())) return "";

  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

// ==========================================
// ALTERNAR PÁGINA PÚBLICA E PAINEL ADM
// ==========================================

function setElementHidden(selector, hidden) {
  document.querySelectorAll(selector).forEach(element => {
    element.classList.toggle("hidden", hidden);
  });
}

function showAdminMode() {
  setElementHidden(".topbar", true);
  setElementHidden(".hero", true);
  setElementHidden("footer", true);

  hide("request-panel");
  hide("receipt");
}

function showPublicMode() {
  setElementHidden(".topbar", false);
  setElementHidden(".hero", false);
  setElementHidden("footer", false);

  hide("dashboard");
  hide("admin-login");
  hide("receipt");

  show("request-panel");
}

// ==========================================
// ACOMPANHAMENTO DA FILA
// ==========================================

function createQueueElement() {
  let element = $("queue-position");

  if (element) return element;

  const receiptText = $("receipt-text");

  if (!receiptText) return null;

  element = document.createElement("div");
  element.id = "queue-position";

  element.style.marginTop = "18px";
  element.style.padding = "16px";
  element.style.borderRadius = "12px";
  element.style.background = "rgba(255,255,255,0.06)";
  element.style.textAlign = "center";
  element.style.lineHeight = "1.6";

  receiptText.insertAdjacentElement("afterend", element);

  return element;
}

async function updateQueuePosition() {
  if (!db || !currentTicketCode) return;

  const element = createQueueElement();

  if (!element) return;

  const { data, error } = await db.rpc("get_queue_position", {
    p_ticket_code: currentTicketCode
  });

  if (error) {
    console.error("Erro ao consultar posição na fila:", error);
    element.textContent =
      "Não foi possível atualizar sua posição. Tente novamente em instantes.";
    return;
  }

  const position = Number(data);

  if (position > 0) {
    const peopleAhead = position - 1;

    element.innerHTML = `
      <strong style="display:block;font-size:17px;">
        📋 Sua posição na fila
      </strong>

      <strong style="display:block;font-size:38px;margin:8px 0;">
        ${position}º
      </strong>

      <span>
        ${
          peopleAhead === 0
            ? "Você é o próximo da fila!"
            : `Existem ${peopleAhead} ${
                peopleAhead === 1
                  ? "pessoa à sua frente"
                  : "pessoas à sua frente"
              }.`
        }
      </span>

      <p style="font-size:12px;margin-top:10px;opacity:0.75;">
        Sua posição é atualizada automaticamente.
      </p>
    `;
  } else {
    element.innerHTML = `
      <strong>📋 Atualização da fila</strong>
      <p>Seu chamado não está mais aguardando na fila.</p>
      <p style="font-size:12px;opacity:0.75;">
        Consulte seu WhatsApp para acompanhar o atendimento.
      </p>
    `;

    stopQueueUpdates();
  }
}

function startQueueUpdates(ticketCode) {
  currentTicketCode = ticketCode;

  if (queueTimer) {
    clearInterval(queueTimer);
  }

  updateQueuePosition();

  queueTimer = setInterval(() => {
    updateQueuePosition();
  }, 10000);
}

function stopQueueUpdates() {
  if (queueTimer) {
    clearInterval(queueTimer);
    queueTimer = null;
  }

  currentTicketCode = null;
}

// ==========================================
// CONSULTAR CHAMADO EXISTENTE PELO WHATSAPP
// ==========================================

async function findExistingTicket(phone) {
  const { data, error } = await db.rpc(
    "get_existing_ticket_by_phone",
    {
      p_phone: phone
    }
  );

  if (error) {
    console.error("Erro ao consultar chamado existente:", error);
    throw error;
  }

  return Array.isArray(data) ? data[0] || null : null;
}

// ==========================================
// MOSTRAR CHAMADO JÁ EXISTENTE
// ==========================================

async function showExistingTicket(ticket) {
  stopQueueUpdates();

  $("ticket-number").textContent = ticket.ticket_code;

  const element = createQueueElement();

  if (ticket.ticket_status === "waiting") {
    $("receipt-text").textContent =
      "Você já está na fila! Seu número já possui um chamado aguardando atendimento.";

    if (element) {
      element.innerHTML = `
        <strong style="font-size:17px;">
          📋 Você já está na fila!
        </strong>
        <p>Recuperamos sua solicitação anterior.</p>
      `;
    }

    hide("request-panel");
    show("receipt");

    startQueueUpdates(ticket.ticket_code);

  } else if (ticket.ticket_status === "active") {
    $("receipt-text").textContent =
      "Você já está em atendimento! Não é necessário abrir outro chamado.";

    if (element) {
      element.innerHTML = `
        <strong style="font-size:17px;">
          ✅ Seu atendimento já foi iniciado!
        </strong>
        <p>Seu chamado está em andamento com a equipe de suporte.</p>
        <p>Protocolo: <strong>${ticket.ticket_code}</strong></p>
      `;
    }

    hide("request-panel");
    show("receipt");
  }
  
  $("request-form").reset();

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });
}

// ==========================================
// GERAR PROTOCOLO
// ==========================================

function generateTicketCode() {
  const date = new Date();

  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();

  const random = Math.random()
    .toString(36)
    .substring(2, 8)
    .toUpperCase();

  return `SUP-${day}${month}${year}-${random}`;
}

// ==========================================
// CADASTRO DE SOLICITAÇÕES
// ==========================================

$("request-form").addEventListener("submit", async (e) => {
  e.preventDefault();

  if (!db) {
    toast("Não foi possível conectar ao banco de dados.");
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
  button.textContent = "VERIFICANDO...";

  try {
    // PRIMEIRO: VERIFICAR SE JÁ EXISTE CHAMADO ABERTO
    const existingTicket = await findExistingTicket(phone);

    if (existingTicket) {
      await showExistingTicket(existingTicket);
      return;
    }

    button.textContent = "ENVIANDO...";

    const ticketCode = generateTicketCode();

    const { error } = await db
      .from("support_requests")
      .insert({
        ticket_code: ticketCode,
        phone: phone,
        reason: reason,
        status: "waiting"
      });

    if (error) {
      console.error("Erro ao registrar chamado:", error);

      // TRATAR DUPLICIDADE CASO OUTRA SOLICITAÇÃO
      // TENHA SIDO CRIADA AO MESMO TEMPO
      if (error.code === "23505") {
        const duplicate = await findExistingTicket(phone);

        if (duplicate) {
          await showExistingTicket(duplicate);
          return;
        }
      }

      toast("Não foi possível registrar. Tente novamente.");
      return;
    }

    $("ticket-number").textContent = ticketCode;

    $("receipt-text").textContent =
      "Sua solicitação foi registrada. Guarde o protocolo abaixo.";

    const element = createQueueElement();

    if (element) {
      element.innerHTML = `
        <strong>✅ Solicitação registrada!</strong>
        <p>Acompanhe sua posição na fila abaixo.</p>
      `;
    }

    hide("request-panel");
    show("receipt");

    $("request-form").reset();

    startQueueUpdates(ticketCode);

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });

  } catch (error) {
    console.error("Erro inesperado:", error);
    toast("Falha na conexão. Tente novamente.");

  } finally {
    button.disabled = false;
    button.innerHTML = 'ENTRAR NA FILA <span>→</span>';
  }
});

// ==========================================
// NOVA SOLICITAÇÃO
// ==========================================

$("new-request").addEventListener("click", () => {
  stopQueueUpdates();

  hide("receipt");
  show("request-panel");
});

// ==========================================
// ACESSO ADMINISTRATIVO
// ==========================================

$("admin-open").addEventListener("click", () => {
  showAdminMode();
  show("admin-login");

  $("admin-login").scrollIntoView({
    behavior: "smooth"
  });
});

$("close-admin").addEventListener("click", () => {
  showPublicMode();
});

// LOGIN ADM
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

  await loadDashboard();
});

// ==========================================
// SAIR DO PAINEL
// ==========================================

$("logout").addEventListener("click", async () => {
  await db.auth.signOut();

  if (refreshTimer) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }

  selectedStatus = null;

  stopQueueUpdates();

  showPublicMode();

  toast("Você saiu do painel administrativo.");
});

// ATUALIZAR
$("refresh").addEventListener("click", loadDashboard);

// ==========================================
// CATEGORIAS DO PAINEL
// ==========================================

const categories = [
  {
    status: "waiting",
    title: "Aguardando",
    icon: "◷",
    color: "waiting"
  },
  {
    status: "active",
    title: "Em andamento",
    icon: "◉",
    color: "active"
  },
  {
    status: "done",
    title: "Concluídos",
    icon: "✓",
    color: "done"
  },
  {
    status: "cancelled",
    title: "Cancelados",
    icon: "×",
    color: "cancelled"
  }
];

// SELECIONAR CATEGORIA
function selectCategory(status) {
  selectedStatus = status;
  renderRequests();
}

window.selectCategory = selectCategory;

// ==========================================
// VERIFICAR ADMINISTRADOR
// ==========================================

async function loadDashboard() {
  showAdminMode();

  const {
    data: { user }
  } = await db.auth.getUser();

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

    showPublicMode();

    toast("Esta conta não tem permissão de administrador.");
    return;
  }

  hide("admin-login");
  show("dashboard");

  await renderRequests();

  if (refreshTimer) {
    clearInterval(refreshTimer);
  }

  refreshTimer = setInterval(renderRequests, 12000);
}

// ==========================================
// PROTEGER TEXTO EXIBIDO
// ==========================================

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

// ==========================================
// CARTÃO DE SOLICITAÇÃO
// ==========================================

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

        ${
          r.status === "waiting"
            ? `<button class="secondary" onclick="changeStatus('${r.id}','active')">
                Iniciar atendimento
              </button>`
            : ""
        }

        ${
          r.status === "active"
            ? `
              <button class="danger" onclick="changeStatus('${r.id}','cancelled')">
                Cancelar chamado
              </button>

              <button class="secondary" onclick="changeStatus('${r.id}','done')">
                Marcar concluído
              </button>
            `
            : ""
        }

      </div>
    </article>
  `;
}

// ==========================================
// ATUALIZAR INDICADORES
// ==========================================

function updateStats(rows) {
  const today = localDateKey(new Date());

  const waiting = rows.filter(r => r.status === "waiting").length;
  const active = rows.filter(r => r.status === "active").length;
  const done = rows.filter(r => r.status === "done").length;
  const cancelled = rows.filter(r => r.status === "cancelled").length;

  const doneToday = rows.filter(r =>
    r.status === "done" &&
    localDateKey(r.updated_at || r.created_at) === today
  ).length;

  $("total-count").textContent = rows.length;
  $("today-count").textContent = doneToday;
  $("waiting-count").textContent = waiting;
  $("active-count").textContent = active;
  $("done-count").textContent = done;
  $("cancelled-count").textContent = cancelled;

  document.querySelectorAll("[data-filter]").forEach(card => {
    const isSelected = card.dataset.filter === selectedStatus;

    card.classList.toggle("selected", isSelected);
    card.setAttribute("aria-pressed", String(isSelected));
  });
}

// ==========================================
// MOSTRAR CATEGORIA SELECIONADA
// ==========================================

function renderSelectedRequests(rows) {
  const list = $("requests-list");
  const title = $("filter-title");
  const description = $("filter-description");

  if (!selectedStatus) {
    title.textContent = "Solicitações";

    description.textContent =
      "Selecione uma categoria acima para visualizar os chamados.";

    list.innerHTML = `
      <div class="select-category-message">
        <span>▦</span>
        <strong>Nenhuma categoria selecionada</strong>
        <p>Clique em Aguardando, Em andamento, Concluídos ou Cancelados para visualizar os chamados.</p>
      </div>
    `;

    return;
  }

  const category = categories.find(c => c.status === selectedStatus);

  if (!category) return;

  const filtered = rows.filter(r => r.status === selectedStatus);

  title.textContent = category.title;

  description.textContent =
    `${filtered.length} ${filtered.length === 1 ? "chamado encontrado" : "chamados encontrados"}.`;

  if (filtered.length === 0) {
    list.innerHTML = `
      <div class="select-category-message">
        <span>${category.icon}</span>
        <strong>Nenhum chamado nesta categoria</strong>
        <p>Quando houver uma solicitação com este status, ela aparecerá aqui.</p>
      </div>
    `;

    return;
  }

  list.innerHTML = filtered.map(requestCard).join("");
}

// ==========================================
// CARREGAR SOLICITAÇÕES
// ==========================================

async function renderRequests() {
  if (!db) return;

  const { data, error } = await db
    .from("support_requests")
    .select("*")
    .order("created_at", { ascending: true })
    .limit(300);

  if (error) {
    console.error("Erro ao carregar chamados:", error);

    $("requests-list").innerHTML =
      '<p class="fine">Não foi possível carregar. Verifique as permissões do banco.</p>';

    return;
  }

  const rows = data || [];

  updateStats(rows);
  renderSelectedRequests(rows);
}

// ==========================================
// ALTERAR STATUS DO CHAMADO
// WHATSAPP COM MENSAGEM COMPLETA
// ==========================================

window.changeStatus = async (id, status) => {
  const whatsappWindow = status === "active"
    ? window.open("about:blank", "_blank")
    : null;

  const { data: request, error: fetchError } = await db
    .from("support_requests")
    .select("phone, reason, ticket_code")
    .eq("id", id)
    .single();

  if (fetchError || !request) {
    if (whatsappWindow) whatsappWindow.close();

    toast("Não foi possível localizar a solicitação.");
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

    const mensagem =
      `👋 Olá! Tudo bem? Aqui é da equipe de suporte.\n\n` +
      `Recebemos sua solicitação pela Central de Suporte.\n\n` +
      `📋 *DADOS DA SOLICITAÇÃO*\n` +
      `🎫 *Protocolo:* ${request.ticket_code}\n` +
      `📝 *Motivo:* ${request.reason}\n\n` +
      `⚠️ *ATENÇÃO — INATIVIDADE*\n` +
      `Pedimos que responda em até 5 minutos para que possamos dar continuidade ao atendimento.\n\n` +
      `Caso não haja resposta, o ADM poderá encerrar o chamado por inatividade. Se precisar de mais tempo, basta nos avisar.\n\n` +
      `📌 *ORIENTAÇÕES*\n` +
      `• Aguarde o atendimento da equipe.\n` +
      `• Evite enviar mensagens repetidas.\n` +
      `• Explique sua situação com clareza.\n\n` +
      `*CENTRAL DE SUPORTE — TH ADM 🦖*`;

    const whatsappUrl =
      "https://wa.me/" + phone +
      "?text=" + encodeURIComponent(mensagem);

    if (whatsappWindow) {
      whatsappWindow.location.href = whatsappUrl;
    } else {
      toast("Pop-up bloqueado. Permita pop-ups para abrir o WhatsApp.");
    }
  }

  toast("Status atualizado.");

  await renderRequests();
};

// ==========================================
// VERIFICAR SESSÃO
// ==========================================

(async () => {
  if (!configured) {
    console.warn("Configure SUPABASE_URL e SUPABASE_ANON_KEY em app.js.");
    return;
  }

  const {
    data: { session }
  } = await db.auth.getSession();

  if (
