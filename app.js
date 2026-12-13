
const SUPABASE_URL = "https://whypuwuefrmlvjbiztgz.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_lHzTnELE7rOHySZi275mfw_L6FPisnO";

const PIX_KEY = "0a8a193a-a7b6-4179-8ac5-42f5bf43fce4";
const PIX_NAME = "MATHEUS HENRIQUE DA COSTA";
const PIX_CITY = "BALNEARIO CAMBORIU";
const PIX_AMOUNT = "2.00";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = id => document.getElementById(id);

let allRequests = [];
let currentFilter = "waiting";
let refreshTimer = null;
let toastTimer = null;
let pendingRequest = null;

const categoryNames = {
  payment_pending: "Aguardando pagamento",
  waiting: "Aguardando",
  active: "Em andamento",
  done: "Concluídos",
  cancelled: "Cancelados"
};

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
  setHidden($("payment-panel"), true);
  setHidden($("receipt"), true);
  setHidden($("admin-login"), true);
  setHidden($("dashboard"), true);

  clearInterval(refreshTimer);
}

function showAdminMode() {
  setHidden(document.querySelector(".topbar"), true);
  setHidden(document.querySelector(".hero"), true);
  setHidden(document.querySelector("footer"), true);

  setHidden($("request-panel"), true);
  setHidden($("payment-panel"), true);
  setHidden($("receipt"), true);
  setHidden($("dashboard"), true);
  setHidden($("admin-login"), false);
}

function showReceipt(title, message, protocol, position = null) {
  setHidden($("request-panel"), true);
  setHidden($("payment-panel"), true);
  setHidden($("receipt"), false);

  $("receipt-title").textContent = title;
  $("receipt-text").textContent = message;
  $("ticket-number").textContent = protocol || "—";

  let positionElement = $("queue-position");

  if (!positionElement) {
    positionElement = document.createElement("p");
    positionElement.id = "queue-position";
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
// PIX - CÓDIGO BR CODE E QR CODE
// ==========================================

function pixField(id, value) {
  return id + String(value.length).padStart(2, "0") + value;
}

function crc16(payload) {
  let crc = 0xFFFF;

  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;

    for (let j = 0; j < 8; j++) {
      if (crc & 0x8000) {
        crc = (crc << 1) ^ 0x1021;
      } else {
        crc <<= 1;
      }

      crc &= 0xFFFF;
    }
  }

  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function generatePixPayload() {
  const merchantAccount =
    pixField("00", "BR.GOV.BCB.PIX") +
    pixField("01", PIX_KEY);

  const additionalData = pixField("05", "***");

  let payload =
    pixField("00", "01") +
    pixField("01", "12") +
    pixField("26", merchantAccount) +
    pixField("52", "0000") +
    pixField("53", "986") +
    pixField("54", PIX_AMOUNT) +
    pixField("58", "BR") +
    pixField("59", PIX_NAME.substring(0, 25)) +
    pixField("60", PIX_CITY.substring(0, 15)) +
    pixField("62", additionalData) +
    "6304";

  payload += crc16(payload);

  return payload;
}

function renderPixQr() {
  const container = $("pix-qrcode");

  if (!container) return;

  container.innerHTML = "";

  if (typeof QRCode === "undefined") {
    container.textContent =
      "QR Code indisponível. Utilize a chave Pix abaixo.";
    return;
  }

  new QRCode(container, {
    text: generatePixPayload(),
    width: 190,
    height: 190,
    correctLevel: QRCode.CorrectLevel.M
  });
}

$("copy-pix").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(PIX_KEY);
    showToast("Chave Pix copiada!");
  } catch (error) {
    $("pix-key").select();
    document.execCommand("copy");
    showToast("Chave Pix copiada!");
  }
});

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

function showExistingTicket(ticket) {
  if (ticket.payment_status === "pending") {
    showReceipt(
      "Pagamento em análise",
      "Já recebemos um chamado com esse número. O comprovante está aguardando conferência pelo ADM. Não envie outro pagamento.",
      ticket.ticket_code
    );

    return;
  }

  if (ticket.ticket_status === "active") {
    showReceipt(
      "Seu chamado está em andamento!",
      "Seu chamado já está em atendimento pela equipe. Aguarde o retorno de um ADM.",
      ticket.ticket_code
    );

    return;
  }

  showReceipt(
    "Você já está na fila!",
    "Seu pagamento foi aprovado e seu chamado está aguardando atendimento. Não é necessário abrir outro chamado.",
    ticket.ticket_code,
    ticket.queue_position
  );
}

// ==========================================
// ETAPA 1 - DADOS DO CHAMADO
// ==========================================

$("request-form").addEventListener("submit", async event => {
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
  button.textContent = "VERIFICANDO...";

  try {
    const existing = await findExistingTicket(phone);

    if (existing) {
      showExistingTicket(existing);
      return;
    }

    pendingRequest = {
      phone,
      reason
    };

    setHidden($("request-panel"), true);
    setHidden($("payment-panel"), false);

    renderPixQr();

    $("payment-panel").scrollIntoView({
      behavior: "smooth",
      block: "center"
    });

  } catch (error) {
    console.error(error);
    showToast("Não foi possível verificar seu número. Tente novamente.");

  } finally {
    button.disabled = false;
    button.innerHTML = originalText;
  }
});

$("back-to-request").addEventListener("click", () => {
  setHidden($("payment-panel"), true);
  setHidden($("request-panel"), false);
});

// ==========================================
// ETAPA 2 - ENVIO DO COMPROVANTE
// ==========================================

$("payment-form").addEventListener("submit", async event => {
  event.preventDefault();

  if (!pendingRequest) {
    showToast("Preencha os dados do chamado novamente.");
    return;
  }

  const file = $("payment-proof").files[0];
  const button = $("payment-form").querySelector('button[type="submit"]');
  const originalText = button.innerHTML;

  if (!file) {
    showToast("Selecione o comprovante do Pix.");
    return;
  }

  const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf"
  ];

  if (!allowedTypes.includes(file.type)) {
    showToast("Formato não permitido. Envie JPG, PNG, WEBP ou PDF.");
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    showToast("O arquivo ultrapassa o limite de 5 MB.");
    return;
  }

  button.disabled = true;
  button.textContent = "ENVIANDO COMPROVANTE...";

  let uploadedPath = null;

  try {
    const existing = await findExistingTicket(pendingRequest.phone);

    if (existing) {
      pendingRequest = null;
      showExistingTicket(existing);
      return;
    }

    const extension = file.name.split(".").pop().toLowerCase();
    const randomId = crypto.randomUUID();

    const filePath = `proofs/${randomId}.${extension}`;

    const { error: uploadError } = await db.storage
      .from("payment-proofs")
      .upload(filePath, file, {
        contentType: file.type,
        upsert: false
      });

    if (uploadError) throw uploadError;

    uploadedPath = filePath;

    const ticketCode = generateTicketCode();

    const { error: insertError } = await db
      .from("support_requests")
      .insert({
        ticket_code: ticketCode,
        phone: pendingRequest.phone,
        reason: pendingRequest.reason,
        status: "waiting",
        payment_status: "pending",
        payment_proof_path: filePath
      });

    if (insertError) {
      if (insertError.code === "23505") {
        const duplicate = await findExistingTicket(pendingRequest.phone);

        if (duplicate) {
          pendingRequest = null;
          showExistingTicket(duplicate);
          return;
        }
      }

      throw insertError;
    }

    pendingRequest = null;

    $("request-form").reset();
    $("payment-form").reset();

    showReceipt(
      "Comprovante enviado!",
      "Seu comprovante foi enviado para análise. Seu chamado ainda não entrou na fila. Aguarde a conferência do pagamento pelo ADM.",
      ticketCode
    );

  } catch (error) {
    console.error("Erro no envio do comprovante:", error);

    if (uploadedPath) {
      await db.storage
        .from("payment-proofs")
        .remove([uploadedPath]);
    }

    showToast(
      error.code === "23505"
        ? "Já existe um chamado aberto com esse número."
        : "Não foi possível enviar. Verifique sua conexão e tente novamente."
    );

  } finally {
    button.disabled = false;
    button.innerHTML = originalText;
  }
});

// ==========================================
// BOTÕES PÚBLICOS
// ==========================================

$("new-request").addEventListener("click", () => {
  pendingRequest = null;

  setHidden($("receipt"), true);
  setHidden($("payment-panel"), true);
  setHidden($("request-panel"), false);

  $("request-panel").scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
});

$("admin-open").addEventListener("click", () => {
  showAdminMode();

  $("admin-login").scrollIntoView({
    behavior: "smooth",
    block: "center"
  });
});

$("close-admin").addEventListener("click", showPublicMode);

// ==========================================
// LOGIN ADMINISTRATIVO
// ==========================================

$("login-form").addEventListener("submit", async event => {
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

  const completedToday = allRequests.filter(request => {
    if (request.status !== "done" || !request.updated_at) return false;

    const updated = new Date(request.updated_at);

    return updated >= todayStart && updated < todayEnd;
  }).length;

  $("total-count").textContent = allRequests.length;
  $("today-count").textContent = completedToday;

  $("payment-pending-count").textContent =
    allRequests.filter(r => r.payment_status === "pending").length;

  $("waiting-count").textContent =
    allRequests.filter(r =>
      r.status === "waiting" && r.payment_status === "approved"
    ).length;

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
// COMPROVANTE - VISUALIZAÇÃO PELO ADM
// ==========================================

async function openPaymentProof(request) {
  if (!request.payment_proof_path) {
    showToast("Este chamado não possui comprovante.");
    return;
  }

  try {
    const { data, error } = await db.storage
      .from("payment-proofs")
      .createSignedUrl(request.payment_proof_path, 60);

    if (error) throw error;

    window.open(data.signedUrl, "_blank");

  } catch (error) {
    console.error("Erro ao abrir comprovante:", error);
    showToast("Não foi possível abrir o comprovante.");
  }
}

// ==========================================
// APROVAR OU REJEITAR PAGAMENTO
// ==========================================

async function reviewPayment(request, decision) {
  if (!["approved", "rejected"].includes(decision)) return;

  const confirmation = decision === "approved"
    ? "Confirma que verificou o recebimento real de R$ 2,00 no Nubank e deseja aprovar este chamado?"
    : "Deseja rejeitar este comprovante? O chamado será cancelado.";

  if (!window.confirm(confirmation)) return;

  const { data: userData, error: userError } = await db.auth.getUser();

  if (userError || !userData.user) {
    showToast("Sessão administrativa não encontrada.");
    return;
  }

  const newStatus = decision === "approved" ? "waiting" : "cancelled";

  const { error } = await db
    .from("support_requests")
    .update({
      payment_status: decision,
      status: newStatus,
      payment_reviewed_at: new Date().toISOString(),
      payment_reviewed_by: userData.user.id,
      updated_at: new Date().toISOString()
    })
    .eq("id", request.id)
    .eq("payment_status", "pending");

  if (error) {
    console.error("Erro ao revisar pagamento:", error);
    showToast("Não foi possível atualizar o pagamento.");
    return;
  }

  showToast(
    decision === "approved"
      ? "Pagamento aprovado! Chamado liberado para a fila."
      : "Pagamento rejeitado. Chamado cancelado."
  );

  await loadRequests();
}

// ==========================================
// MENSAGEM AUTOMÁTICA DO WHATSAPP
// ==========================================

function createWhatsAppMessage(request) {
  return `👋 Olá! Tudo bem? Aqui é da equipe de suporte.

Recebemos sua solicitação pela Central de Suporte.

📋 DADOS DA SOLICITAÇÃO
🎫 Protocolo: ${request.ticket_code}
📝 Motivo: ${request.reason}

⚠️ ATENÇÃO — INATIVIDADE
Pedimos que responda em até 5 minutos para que possamos dar continuidade ao atendimento.

Caso não haja resposta, o ADM poderá encerrar o chamado por inatividade. Se precisar de mais tempo, basta nos avisar.

📌 ORIENTAÇÕES
• Aguarde o atendimento da equipe.
• Evite enviar mensagens repetidas.
• Explique sua situação com clareza.

CENTRAL DE SUPORTE — TH ADM 🦖`;
}

function openWhatsApp(request, target = "_blank") {
  const phone = normalizePhone(request.phone);
  const message = createWhatsAppMessage(request);

  const url =
    `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;

  return window.open(url, target);
}

// ==========================================
// CARTÕES DOS CHAMADOS
// ==========================================

function createRequestCard(request) {
  const card = document.createElement("article");
  card.className = "request-card";

  const header = document.createElement("div");
  header.className = "request-card-head";

  const protocol = document.createElement("strong");
  protocol.textContent = request.ticket_code || "Sem protocolo";

  const status = document.createElement("span");
  status.className = `status ${
    request.payment_status === "pending"
      ? "payment-pending"
      : request.status
  }`;

  status.textContent = request.payment_status === "pending"
    ? "Pagamento pendente"
    : categoryNames[request.status] || request.status;

  header.append(protocol, status);

  const phone = document.createElement("p");
  phone.textContent = `WhatsApp: +${request.phone || ""}`;

  const reason = document.createElement("p");
  reason.textContent = `Motivo: ${request.reason || "Não informado"}`;

  const date = document.createElement("small");
  date.textContent = `Recebido em: ${formatDate(request.created_at)}`;

  const actions = document.createElement("div");
  actions.className = "request-actions";

  if (request.payment_status === "pending") {
    const proofButton = document.createElement("button");
    proofButton.textContent = "VER COMPROVANTE";
    proofButton.addEventListener("click", () => openPaymentProof(request));
    actions.appendChild(proofButton);

    const approveButton = document.createElement("button");
    approveButton.textContent = "APROVAR PAGAMENTO";
    approveButton.className = "primary";
    approveButton.addEventListener("click", () => reviewPayment(request, "approved"));
    actions.appendChild(approveButton);

    const rejectButton = document.createElement("button");
    rejectButton.textContent = "REJEITAR PAGAMENTO";
    rejectButton.className = "danger";
    rejectButton.addEventListener("click", () => reviewPayment(request, "rejected"));
    actions.appendChild(rejectButton);

  } else {
    if (request.status === "waiting") {
      const startButton = document.createElement("button");
      startButton.textContent = "INICIAR ATENDIMENTO";
      startButton.className = "primary";

    startButton.addEventListener("click", async () => {
        // Abre uma janela durante o clique para evitar bloqueio de pop-up.
        const whatsappWindow = window.open("about:blank", "_blank");

        const { error } = await db
          .from("support_requests")
          .update({
            status: "active",
            updated_at: new Date().toISOString()
          })
          .eq("id", request.id);

        if (error) {
          if (whatsappWindow) whatsappWindow.close();

          console.error("Erro ao iniciar atendimento:", error);
          showToast("Não foi possível iniciar o atendimento.");
          return;
        }

        const phoneNumber = normalizePhone(request.phone);
        const message = createWhatsAppMessage(request);

        const whatsappUrl =
          `https://wa.me/${phoneNumber}?text=${encodeURIComponent(message)}`;

        if (whatsappWindow) {
          whatsappWindow.location.href = whatsappUrl;
        } else {
          showToast("Pop-up bloqueado. Use ABRIR WHATSAPP no chamado.");
        }

        await loadRequests();
      });

      actions.appendChild(startButton);
    }

    if (request.status === "active") {
      const doneButton = document.createElement("button");
      doneButton.textContent = "FINALIZAR CHAMADO";
      doneButton.className = "primary";

      doneButton.addEventListener("click", async () => {
        const { error } = await db
          .from("support_requests")
          .update({
            status: "done",
            updated_at: new Date().toISOString()
          })
          .eq("id", request.id);

        if (error) {
          showToast("Não foi possível finalizar o atendimento.");
          return;
        }

        showToast("Chamado finalizado!");
        await loadRequests();
      });

      actions.appendChild(doneButton);

      const whatsappButton = document.createElement("button");
      whatsappButton.textContent = "ABRIR WHATSAPP";
      whatsappButton.addEventListener("click", () => {
        openWhatsApp(request);
      });

      actions.appendChild(whatsappButton);
    }
  }

  card.append(header, phone, reason, date, actions);

  return card;
          }

// ==========================================
// EXIBIR CHAMADOS
// ==========================================

function renderRequests() {
  const container = $("requests-list");
  if (!container) return;

  container.innerHTML = "";

  const filtered = allRequests.filter(request => {
    if (currentFilter === "payment_pending") {
      return request.payment_status === "pending";
    }

    if (currentFilter === "waiting") {
      return request.status === "waiting" &&
        request.payment_status === "approved";
    }

    if (currentFilter === "active") {
      return request.status === "active";
    }

    if (currentFilter === "done") {
      return request.status === "done";
    }

    if (currentFilter === "cancelled") {
      return request.status === "cancelled";
    }

    return false;
  });

  if (filtered.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-message";
    empty.textContent = "Nenhum chamado nesta categoria.";
    container.appendChild(empty);
    return;
  }

  filtered.forEach(request => {
    container.appendChild(createRequestCard(request));
  });
}

// ==========================================
// ATUALIZAR PAINEL
// ==========================================

$("refresh").addEventListener("click", async () => {
  await loadRequests();
  showToast("Painel atualizado!");
});

// ==========================================
// SAIR DO PAINEL
// ==========================================

$("logout").addEventListener("click", async () => {
  clearInterval(refreshTimer);

  const { error } = await db.auth.signOut();

  if (error) {
    showToast("Não foi possível sair da conta.");
    return;
  }

                             allRequests = [];
  showPublicMode();
  showToast("Sessão encerrada.");
});

// ==========================================
// INICIALIZAÇÃO
// ==========================================

async function initializeApp() {
  if ($("pix-key")) {
    $("pix-key").value = PIX_KEY;
  }

  try {
    const { data } = await db.auth.getSession();

    if (data.session) {
      await loadDashboard(data.session.user);
    } else {
      showPublicMode();
    }
  } catch (error) {
    console.error("Erro ao iniciar:", error);
    showPublicMode();
  }
}

document.addEventListener("DOMContentLoaded", initializeApp);
