
// ==========================================
// CENTRAL DE SUPORTE - TH ADM
// ==========================================

const SUPABASE_URL = "https://whypuwuefrmlvjbiztgz.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_lHzTnELE7rOHySZi275mfw_L6FPisnO";

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

const $ = (id) => document.getElementById(id);

let allRequests = [];
let currentFilter = "waiting";
let refreshTimer = null;
let toastTimer = null;

const categoryNames = {
  waiting: "Aguardando",
  active: "Em andamento",
  done: "Concluídos",
  cancelled: "Cancelados"
};

// ==========================================
// FUNÇÕES GERAIS
// ==========================================

function setHidden(element, hidden) {
  if (element) element.classList.toggle("hidden", hidden);
}

function showToast(message) {
  const toast = $("toast");
  if (!toast) return;

  toast.textContent = message;
  setHidden(toast, false);

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => setHidden(toast, true), 3500);
}

function normalizePhone(value) {
  let digits = String(value || "").replace(/\D/g, "");

  if (digits.length === 10 || digits.length === 11) {
    digits = "55" + digits;
  }

  return digits;
}

function formatDate(value) {
  if (!value) return "Data não disponível";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Data não disponível";
  }

  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function generateTicketCode() {
  const date = new Date();

  const datePart = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("");

  const randomPart = Math.floor(1000 + Math.random() * 9000);

  return `TH-${datePart}-${randomPart}`;
}

function showPublicMode() {
  setHidden(document.querySelector(".topbar"), false);
  setHidden(document.querySelector(".hero"), false);
  setHidden(document.querySelector("footer"), false);

  setHidden($("request-panel"), false);
  setHidden($("receipt"), true);
  setHidden($("admin-login"), true);
  setHidden($("dashboard"), true);
}

function showAdminMode() {
  setHidden(document.querySelector(".topbar"), true);
  setHidden(document.querySelector(".hero"), true);
  setHidden(document.querySelector("footer"), true);

  setHidden($("request-panel"), true);
  setHidden($("receipt"), true);
  setHidden($("dashboard"), true);
  setHidden($("admin-login"), false);
}

// ==========================================
// COMPROVANTE DO CHAMADO
// ==========================================

function showReceipt(title, message, protocol, position = null) {
  setHidden($("request-panel"), true);
  setHidden($("receipt"), false);

  $("receipt-title").textContent = title;
  $("receipt-text").textContent = message;
  $("ticket-number").textContent = protocol || "—";

  let positionElement = $("queue-position");

  if (!positionElement) {
    positionElement = document.createElement("p");
    positionElement.id = "queue-position";
    positionElement.className = "fine";

    $("ticket-number").parentElement.appendChild(positionElement);
  }

  const queuePosition = Number(position);

  if (Number.isFinite(queuePosition) && queuePosition > 0) {
    positionElement.textContent = `${queuePosition}º LUGAR`;
    setHidden(positionElement, false);
  } else {
    positionElement.textContent = "";
    setHidden(positionElement, true);
  }

  $("receipt").scrollIntoView({
    behavior: "smooth",
    block: "center"
  });
}

// ==========================================
// CONSULTAR CHAMADO EXISTENTE
// ==========================================

async function findExistingTicket(phone) {
  const { data, error } = await db.rpc(
    "get_existing_ticket_by_phone",
    {
      p_phone: normalizePhone(phone)
    }
  );

  if (error) {
    console.error("Erro ao consultar chamado:", error);
    throw error;
  }

  if (!data || data.length === 0) {
    return null;
  }

  return {
    ...data[0],
    queue_position: Number(data[0].queue_position) || 0
  };
}

// ==========================================
// MENSAGEM DE CHAMADO EXISTENTE
// ==========================================

function showExistingTicket(ticket) {
  const isActive = ticket.ticket_status === "active";

  if (isActive) {
    showReceipt(
      "Seu chamado está em andamento!",
      "Seu chamado já está em atendimento pela equipe. Aguarde o retorno de um ADM.",
      ticket.ticket_code
    );

    return;
  }

  showReceipt(
    "⚠️ ATENÇÃO! Você já está na fila!",
    "Você já está aguardando na fila. Aguarde que algum ADM irá responder em breve. Não é necessário abrir outro chamado.",
    ticket.ticket_code,
    ticket.queue_position
  );
}

// ==========================================
// CADASTRO DE CHAMADO
// ==========================================

$("request-form").addEventListener("submit", async (event) => {
  event.preventDefault();

  const button = $("request-form").querySelector('button[type="submit"]');
  const originalText = button.innerHTML;

  const phone = normalizePhone($("phone").value);
  const reason = $("reason").value.trim();

  if (phone.length !== 12 && phone.length !== 13) {
    showToast("Digite um número de WhatsApp válido.");
    return;
  }

  if (reason.length < 3) {
    showToast("Informe o motivo do atendimento.");
    return;
  }

  if (!$("consent").checked) {
    showToast("É necessário aceitar o aviso de privacidade.");
    return;
  }

  button.disabled = true;
  button.textContent = "REGISTRANDO...";

  try {
    // VERIFICA SE JÁ EXISTE CHAMADO ABERTO
    const existing = await findExistingTicket(phone);

    if (existing) {
      showExistingTicket(existing);
      return;
    }

    // GERA O PROTOCOLO
    const ticketCode = generateTicketCode();

    // REGISTRA O CHAMADO
    const { error } = await db
      .from("support_requests")
      .insert({
        ticket_code: ticketCode,
        phone,
        reason,
        status: "waiting"
      });

    if (error) {
      // TRATA TENTATIVA DUPLICADA
      if (error.code === "23505") {
        const duplicate = await findExistingTicket(phone);

        if (duplicate) {
          showExistingTicket(duplicate);
          return;
        }
      }

      throw error;
    }

    // CONSULTA A POSIÇÃO DO CHAMADO RECÉM-CRIADO
    let newPosition = 0;

    try {
      const newTicket = await findExistingTicket(phone);

      if (newTicket) {
        newPosition = Number(newTicket.queue_position) || 0;
      }
    } catch (lookupError) {
      console.error(
        "Chamado registrado, mas não foi possível consultar a posição:",
        lookupError
      );
    }

    // MOSTRA O COMPROVANTE COM A POSIÇÃO
    showReceipt(
      "Você entrou na fila!",
      "✅ Seu chamado foi registrado com sucesso! Você entrou na fila de atendimento. Aguarde que um ADM irá responder em breve.",
      ticketCode,
      newPosition
    );

    $("request-form").reset();

  } catch (error) {
    console.error("Erro ao registrar chamado:", error);
    showToast("Não foi possível registrar. Tente novamente.");
  } finally {
    button.disabled = false;
    button.innerHTML = originalText;
  }
});

// ==========================================
// BOTÕES PÚBLICOS
// ==========================================

$("new-request").addEventListener("click", () => {
  setHidden($("receipt"), true);
  setHidden($("request-panel"), false);

  $("request-panel").scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
});

$("admin-open").addEventListener("click", () => {
  showAdminMode();

  $("admin-login").classList.remove("hidden");
  $("dashboard").classList.add("hidden");

  $("admin-login").scrollIntoView({
    behavior: "smooth",
    block: "center"
  });
});

$("close-admin").addEventListener("click", showPublicMode);

// ==========================================
// LOGIN ADMINISTRATIVO
// ==========================================

$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();

  const button = $("login-form").querySelector('button[type="submit"]');
  const originalText = button.innerHTML;

  const email = $("email").value.trim();
  const password = $("password").value;

  button.disabled = true;
  button.textContent = "ENTRANDO...";

  try {
    const { data, error } = await db.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    await loadDashboard(data.user);

  } catch (error) {
    console.error("Erro no login:", error);
    showToast("E-mail ou senha incorretos, ou acesso não autorizado.");
  } finally {
    button.disabled = false;
    button.innerHTML = originalText;
  }
});

// ==========================================
// VERIFICAR ADMINISTRADOR
// ==========================================

async function isAuthorizedAdmin(user) {
  if (!user) return false;

  const { data, error } = await db
    .from("admins")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    console.error("Erro ao verificar administrador:", error);
    return false;
  }

  return Boolean(data);
}

// ==========================================
// CARREGAR PAINEL
// ==========================================

async function loadDashboard(user = null) {
  showAdminMode();

  let currentUser = user;

  if (!currentUser) {
    const { data, error } = await db.auth.getUser();

    if (error || !data.user) {
      showPublicMode();
      return;
    }

    currentUser = data.user;
  }

  const authorized = await isAuthorizedAdmin(currentUser);

  if (!authorized) {
    await db.auth.signOut();
    showPublicMode();
    showToast("Esta conta não tem autorização administrativa.");
    return;
  }

  setHidden($("admin-login"), true);
  setHidden($("dashboard"), false);

  await loadRequests();

  clearInterval(refreshTimer);

  refreshTimer = setInterval(() => {
    loadRequests();
  }, 12000);
}

// ==========================================
// BUSCAR CHAMADOS
// ==========================================

async function loadRequests() {
  const { data, error } = await db
    .from("support_requests")
    .select("*")
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Erro ao carregar chamados:", error);
    showToast("Não foi possível atualizar os chamados.");
    return;
  }

  allRequests = data || [];

  updateDashboardCounts();
  renderRequests();
}

// ==========================================
// INDICADORES
// ==========================================

function updateDashboardCounts() {
  const today = new Date();

  const todayStart = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );

  const todayEnd = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + 1
  );

  const completedToday = allRequests.filter((request) => {
    if (request.status !== "done" || !request.updated_at) return false;

    const updated = new Date(request.updated_at);

    return updated >= todayStart && updated < todayEnd;
  }).length;

  $("total-count").textContent = allRequests.length;
  $("today-count").textContent = completedToday;

  $("waiting-count").textContent =
    allRequests.filter(r => r.status === "waiting").length;

  $("active-count").textContent =
    allRequests.filter(r => r.status === "active").length;

  $("done-count").textContent =
    allRequests.filter(r => r.status === "done").length;

  $("cancelled-count").textContent =
    allRequests.filter(r => r.status === "cancelled").length;
}

// ==========================================
// FILTROS
// ==========================================

window.selectCategory = function(category) {
  if (!categoryNames[category]) return;

  currentFilter = category;

  document.querySelectorAll("[data-filter]").forEach(button => {
    const selected = button.dataset.filter === category;

    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });

  $("filter-title").textContent = categoryNames[category];
  $("filter-description").textContent =
    `Exibindo chamados: ${categoryNames[category].toLowerCase()}.`;

  renderRequests();
};

// ==========================================
// CARTÕES DE CHAMADOS
// ==========================================

function createRequestCard(request) {
  const card = document.createElement("article");
  card.className = "request-card";

  const header = document.createElement("div");
  header.className = "request-card-head";

  const protocol = document.createElement("strong");
  protocol.textContent = request.ticket_code || "Sem protocolo";

  const status = document.createElement("span");
  status.className = `status status-${request.status}`;
  status.textContent = categoryNames[request.status] || request.status;

  header.append(protocol, status);

  const phone = document.createElement("p");
  phone.textContent = `WhatsApp: +${request.phone || ""}`;

  const reason = document.createElement("p");
  reason.textContent = `Motivo: ${request.reason || "Não informado"}`;

  const date = document.createElement("small");
  date.textContent = `Recebido em: ${formatDate(request.created_at)}`;

  const actions = document.createElement("div");
  actions.className = "request-actions";

  if (request.status === "waiting") {
    const startButton = document.createElement("button");
    startButton.className = "primary";
    startButton.type = "button";
    startButton.textContent = "Iniciar atendimento";

    startButton.addEventListener("click", () => {
      changeStatus(request, "active", true);
    });

    const cancelButton = document.createElement("button");
    cancelButton.className = "secondary";
    cancelButton.type = "button";
    cancelButton.textContent = "Cancelar";

    cancelButton.addEventListener("click", () => {
      changeStatus(request, "cancelled");
    });

    actions.append(startButton, cancelButton);
  }

  if (request.status === "active") {
    const whatsappButton = document.createElement("button");
    whatsappButton.className = "secondary";
    whatsappButton.type = "button";
    whatsappButton.textContent = "Abrir WhatsApp";

    whatsappButton.addEventListener("click", () => openWhatsApp(request));

    const doneButton = document.createElement("button");
    doneButton.className = "primary";
    doneButton.type = "button";
    doneButton.textContent = "Concluir atendimento";

    doneButton.addEventListener("click", () => {
      changeStatus(request, "done");
    });

    const cancelButton = document.createElement("button");
    cancelButton.className = "secondary";
    cancelButton.type = "button";
    cancelButton.textContent = "Cancelar chamado";

    cancelButton.addEventListener("click", () => {
      changeStatus(request, "cancelled");
    });

    actions.append(whatsappButton, doneButton, cancelButton);
  }

  card.append(header, phone, reason, date, actions);

  return card;
}

// ==========================================
// EXIBIR LISTA
// ==========================================

function renderRequests() {
  const list = $("requests-list");
  if (!list) return;

  list.innerHTML = "";

  const filtered = allRequests.filter(
    request => request.status === currentFilter
  );

  if (filtered.length === 0) {
    const empty = document.createElement("p");
    empty.className = "fine";
    empty.textContent = "Nenhum chamado nesta categoria.";
    list.appendChild(empty);
    return;
  }

  filtered.forEach(request => {
    list.appendChild(createRequestCard(request));
  });
}

// ==========================================
// WHATSAPP
// ==========================================

function createWhatsAppMessage(request) {
  return `👋 Olá! Tudo bem? Aqui é da equipe de suporte.

Recebemos sua solicitação pela Central de Suporte.

📋 *DADOS DA SOLICITAÇÃO*
🎫 *Protocolo:* ${request.ticket_code}
📝 *Motivo:* ${request.reason}

⚠️ *ATENÇÃO — INATIVIDADE*
Pedimos que responda em até 5 minutos para que possamos dar continuidade ao atendimento.

Caso não haja resposta, o ADM poderá encerrar o chamado por inatividade. Se precisar de mais tempo, basta nos avisar.

📌 *ORIENTAÇÕES*
• Aguarde o atendimento da equipe.
• Evite enviar mensagens repetidas.
• Explique sua situação com clareza.

*CENTRAL DE SUPORTE — TH ADM 🦖*`;
}

function openWhatsApp(request) {
  const phone = normalizePhone(request.phone);

  if (!phone) {
    showToast("Número de WhatsApp inválido.");
    return;
  }

  const message = createWhatsAppMessage(request);

  const url =
    `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;

  window.open(url, "_blank");
}

// ==========================================
// ALTERAR STATUS
// ==========================================

async function changeStatus(request, newStatus, openChat = false) {
  if (!["waiting", "active", "done", "cancelled"].includes(newStatus)) {
    return;
  }

  if (openChat) {
    openWhatsApp(request);
  }

  const { error } = await db
    .from("support_requests")
    .update({
      status: newStatus,
      updated_at: new Date().toISOString()
    })
    .eq("id", request.id);

  if (error) {
    console.error("Erro ao alterar status:", error);
    showToast("Não foi possível atualizar o chamado.");
    return;
  }

  showToast(
    newStatus === "active"
      ? "Atendimento iniciado."
      : newStatus === "done"
        ? "Chamado concluído."
        : "Chamado cancelado."
  );

  await loadRequests();
}

// ==========================================
// ATUALIZAR E SAIR
// ==========================================

$("refresh").addEventListener("click", async () => {
  await loadRequests();
  showToast("Painel atualizado.");
});

$("logout").addEventListener("click", async () => {
  clearInterval(refreshTimer);

  await db.auth.signOut();

  $("login-form").reset();
  showPublicMode();

  showToast("Você saiu do painel administrativo.");
});

// ==========================================
// VERIFICAR SESSÃO
// ==========================================

async function checkSession() {
  const { data, error } = await db.auth.getSession();

  if (error || !data.session) {
    showPublicMode();
    return;
  }

  await loadDashboard(data.session.user);
}

// ==========================================
// INICIALIZAÇÃO
// ==========================================

showPublicMode();
checkSession();
