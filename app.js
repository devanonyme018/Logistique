import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {
  inMemoryPersistence,
  initializeAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  getDatabase,
  onDisconnect,
  onValue,
  push,
  ref,
  serverTimestamp,
  set,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-database.js";

const FOUNDER_EMAIL = "forces.speciales.francaises.rp@gmail.com";
const tabs = [
  { id: "overview", label: "Tableau de bord" },
  { id: "orders", label: "Commandes" },
  { id: "inventory", label: "Marchandises" },
  { id: "shipments", label: "Expéditions" },
  { id: "suppliers", label: "Fournisseurs" },
];
const roles = {
  responsable_logistique: {
    label: "Responsable logistique",
    views: tabs.map(({ id }) => id),
  },
  gestionnaire_stock: {
    label: "Gestionnaire de stock",
    views: ["overview", "orders", "inventory"],
  },
  responsable_expeditions: {
    label: "Responsable des expéditions",
    views: ["overview", "orders", "shipments"],
  },
  personnel: {
    label: "Simple personnel",
    views: ["orders"],
  },
};

function hasRole(roleId) {
  return typeof roleId === "string" && Object.hasOwn(roles, roleId);
}

const firebaseConfig = {
  apiKey: "AIzaSyBvA_zcxW2tdCEGMh38NANr3s8OWi25y9o",
  authDomain: "fsf-rp-f24b8.firebaseapp.com",
  databaseURL: "https://fsf-rp-f24b8-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "fsf-rp-f24b8",
  storageBucket: "fsf-rp-f24b8.firebasestorage.app",
  messagingSenderId: "477653324768",
  appId: "1:477653324768:web:b1d27442deeadde57c5185",
  measurementId: "G-RRJ1LD4CD7",
};

const app = initializeApp(firebaseConfig);
const auth = initializeAuth(app, { persistence: inMemoryPersistence });
const database = getDatabase(app);

const elements = {
  authScreen: document.querySelector("#auth-screen"),
  dashboard: document.querySelector("#dashboard"),
  form: document.querySelector("#auth-form"),
  email: document.querySelector("#email"),
  password: document.querySelector("#password"),
  message: document.querySelector("#auth-message"),
  submit: document.querySelector("#submit-button"),
  togglePassword: document.querySelector("#toggle-password"),
  logout: document.querySelector("#logout-button"),
  logoutMessage: document.querySelector("#logout-message"),
  workspaceMessage: document.querySelector("#workspace-message"),
  membersNav: document.querySelector("#members-nav-button"),
  onlineSummary: document.querySelector("#online-summary"),
  membersList: document.querySelector("#members-list"),
  ordersList: document.querySelector("#orders-list"),
  navButtons: [...document.querySelectorAll("[data-view]")],
  views: [...document.querySelectorAll("[data-view-panel]")],
};

const state = {
  user: null,
  isFounder: false,
  role: null,
  activeView: null,
  memberProfiles: {},
  presence: {},
  orders: {},
  listeners: [],
  connectedListener: null,
  presenceRef: null,
  presenceData: null,
};

elements.message.textContent = "";

elements.togglePassword.addEventListener("click", () => {
  const showing = elements.password.type === "text";
  elements.password.type = showing ? "password" : "text";
  elements.togglePassword.textContent = showing ? "Afficher" : "Masquer";
  elements.togglePassword.setAttribute("aria-label", showing ? "Afficher le mot de passe" : "Masquer le mot de passe");
});

elements.form.addEventListener("submit", async (event) => {
  event.preventDefault();

  document.querySelectorAll(".field-error").forEach((item) => { item.textContent = ""; });
  elements.message.textContent = "";

  const email = elements.email.value.trim();
  const password = elements.password.value;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    document.querySelector("#email-error").textContent = "Indiquez une adresse e-mail valide.";
    return;
  }
  if (!password) {
    document.querySelector("#password-error").textContent = "Saisissez votre mot de passe.";
    return;
  }

  elements.submit.disabled = true;

  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (error) {
    elements.message.textContent = getAuthErrorMessage(error);
  } finally {
    elements.submit.disabled = false;
  }
});

function getAuthErrorMessage(error) {
  const messages = {
    "auth/invalid-credential": "Adresse e-mail ou mot de passe incorrect.",
    "auth/invalid-email": "Adresse e-mail invalide.",
    "auth/network-request-failed": "Connexion à Firebase impossible. Vérifiez votre connexion Internet puis réessayez.",
    "auth/operation-not-allowed": "La connexion par e-mail n'est pas activée dans Firebase.",
    "auth/too-many-requests": "Trop de tentatives. Réessayez plus tard.",
    "auth/unauthorized-domain": "Ce domaine n'est pas autorisé dans Firebase Authentication.",
    "auth/user-disabled": "Ce compte a été désactivé.",
  };
  return messages[error.code] || "Impossible d'accéder au compte pour le moment.";
}

function getDatabaseErrorMessage(error) {
  if (error.code === "PERMISSION_DENIED" || error.code === "permission-denied") {
    return "Firebase a refusé l'accès. Vérifiez que les règles Realtime Database de database.rules.json sont publiées.";
  }
  if (error.code === "NETWORK_ERROR" || error.code === "network-error") {
    return "Connexion à Firebase Realtime Database impossible. Vérifiez votre connexion Internet.";
  }
  return `Erreur Firebase Realtime Database : ${error.message || "erreur inconnue"}`;
}

function showDatabaseError(error) {
  elements.workspaceMessage.textContent = getDatabaseErrorMessage(error);
}

function stopDataListeners() {
  state.listeners.forEach((unsubscribe) => unsubscribe());
  state.listeners = [];
  state.connectedListener?.();
  state.connectedListener = null;
}

async function stopPresence() {
  state.connectedListener?.();
  state.connectedListener = null;
  const connectionRef = state.presenceRef;
  state.presenceRef = null;
  if (!connectionRef) return;
  await set(connectionRef, { ...state.presenceData, online: false });
  await onDisconnect(connectionRef).cancel();
  state.presenceData = null;
}

function isAllowed(viewId) {
  if (viewId === "members") return state.isFounder;
  return state.isFounder || (hasRole(state.role) && roles[state.role].views.includes(viewId));
}

function selectView(viewId) {
  if (!isAllowed(viewId)) return;
  state.activeView = viewId;
  elements.views.forEach((view) => {
    view.hidden = view.dataset.viewPanel !== viewId;
  });
  elements.navButtons.forEach((button) => {
    const active = button.dataset.view === viewId;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  elements.workspaceMessage.textContent = "";
}

function refreshNavigation() {
  if (!state.isFounder && !state.role) {
    elements.navButtons.forEach((button) => { button.hidden = true; });
    elements.views.forEach((view) => { view.hidden = true; });
    elements.workspaceMessage.textContent = "Chargement de vos accès…";
    return;
  }

  elements.navButtons.forEach((button) => {
    const viewId = button.dataset.view;
    button.hidden = !isAllowed(viewId);
  });

  if (!state.activeView || !isAllowed(state.activeView)) {
    const firstAllowed = tabs.find(({ id }) => isAllowed(id));
    if (firstAllowed) {
      selectView(firstAllowed.id);
    } else {
      state.activeView = null;
      elements.views.forEach((view) => { view.hidden = true; });
      elements.workspaceMessage.textContent = "Aucun onglet ne vous est actuellement autorisé. Contactez le fondateur.";
    }
  }
}

function renderMembers() {
  const profilesByUid = new Map(
    Object.entries(state.memberProfiles).map(([uid, member]) => [
      uid,
      { ...(member?.profile || {}), role: member?.role },
    ]),
  );

  Object.entries(state.presence).forEach(([uid, connections]) => {
    if (!profilesByUid.has(uid)) {
      const connection = Object.values(connections || {})[0] || {};
      profilesByUid.set(uid, { email: connection.email || "Membre", displayName: connection.displayName || "" });
    }
  });

  const members = [...profilesByUid.entries()].sort(([, first], [, second]) =>
    (first.email || first.displayName || "").localeCompare(second.email || second.displayName || ""),
  );
  const onlineCount = Object.values(state.presence).filter((connections) =>
    Object.values(connections || {}).some((connection) => connection?.online === true),
  ).length;

  elements.onlineSummary.textContent =
    `${onlineCount} membre${onlineCount === 1 ? "" : "s"} en ligne · ${members.length} membre${members.length === 1 ? "" : "s"} connu${members.length === 1 ? "" : "s"}`;
  elements.membersList.replaceChildren();

  if (members.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 3;
    cell.className = "empty-state";
    cell.textContent = "Aucun membre enregistré pour le moment.";
    row.append(cell);
    elements.membersList.append(row);
    return;
  }

  members.forEach(([uid, profile]) => {
    const row = document.createElement("tr");
    const memberCell = document.createElement("td");
    const memberEmail = profile.email || "Adresse e-mail indisponible";
    memberCell.textContent = profile.displayName ? `${profile.displayName} · ${memberEmail}` : memberEmail;
    row.append(memberCell);

    const isOnline = Object.values(state.presence[uid] || {}).some((connection) => connection?.online === true);
    const presenceCell = document.createElement("td");
    const presenceLabel = document.createElement("span");
    presenceLabel.className = `member-status${isOnline ? " online" : ""}`;
    presenceLabel.textContent = isOnline ? "En ligne" : "Hors ligne";
    presenceCell.append(presenceLabel);
    row.append(presenceCell);

    const isFounderMember = memberEmail.trim().toLowerCase() === FOUNDER_EMAIL;
    const roleCell = document.createElement("td");
    const roleSelect = document.createElement("select");
    const memberRole = isFounderMember ? "fondateur" : (hasRole(profile.role) ? profile.role : "personnel");
    roleSelect.className = "member-role-select";
    roleSelect.setAttribute("aria-label", `Rôle de ${memberEmail}`);

    if (isFounderMember) {
      const option = document.createElement("option");
      option.value = "fondateur";
      option.textContent = "Fondateur";
      roleSelect.append(option);
      roleSelect.disabled = true;
    } else {
      Object.entries(roles).forEach(([roleId, role]) => {
        const option = document.createElement("option");
        option.value = roleId;
        option.textContent = role.label;
        roleSelect.append(option);
      });
      roleSelect.value = memberRole;
      roleSelect.addEventListener("change", async () => {
        const previousRole = memberRole;
        roleSelect.disabled = true;
        try {
          await set(ref(database, `members/${uid}/role`), roleSelect.value);
        } catch (error) {
          roleSelect.value = previousRole;
          showDatabaseError(error);
        } finally {
          roleSelect.disabled = false;
        }
      });
    }

    roleCell.append(roleSelect);
    row.append(roleCell);

    elements.membersList.append(row);
  });
}

function renderOrders() {
  elements.ordersList.replaceChildren();
  const orders = Object.entries(state.orders || {});

  if (orders.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 4;
    cell.className = "empty-state";
    cell.textContent = "Aucune commande enregistrée pour le moment.";
    row.append(cell);
    elements.ordersList.append(row);
    return;
  }

  orders.reverse().forEach(([orderId, order]) => {
    const row = document.createElement("tr");
    const values = [
      typeof order?.reference === "string" && order.reference.trim() ? order.reference : orderId,
      typeof order?.destination === "string" && order.destination.trim() ? order.destination : "—",
      typeof order?.status === "string" && order.status.trim() ? order.status : "—",
      typeof order?.date === "string" && order.date.trim()
        ? order.date
        : (typeof order?.createdAt === "number" ? new Date(order.createdAt).toLocaleDateString("fr-FR") : "—"),
    ];

    values.forEach((value) => {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    });
    elements.ordersList.append(row);
  });
}

function startFounderSubscriptions() {
  state.listeners.push(onValue(ref(database, "members"), (snapshot) => {
    state.memberProfiles = snapshot.exists() ? snapshot.val() : {};
    renderMembers();
  }, showDatabaseError));
  state.listeners.push(onValue(ref(database, "presence"), (snapshot) => {
    state.presence = snapshot.exists() ? snapshot.val() : {};
    renderMembers();
  }, showDatabaseError));
}

function startMemberRoleSubscription(user) {
  const roleRef = ref(database, `members/${user.uid}/role`);
  state.listeners.push(onValue(roleRef, (snapshot) => {
    if (state.user?.uid !== user.uid) return;
    const savedRole = snapshot.val();
    state.role = hasRole(savedRole) ? savedRole : "personnel";
    refreshNavigation();
  }, showDatabaseError));
}

function startOrderSubscription() {
  state.listeners.push(onValue(ref(database, "orders"), (snapshot) => {
    state.orders = snapshot.exists() ? snapshot.val() : {};
    renderOrders();
  }, showDatabaseError));
}

function startPresence(user) {
  const connectionRef = push(ref(database, `presence/${user.uid}`));
  if (!connectionRef.key) {
    showDatabaseError({ message: "Impossible de créer une connexion de présence." });
    return;
  }
  state.presenceRef = connectionRef;
  state.presenceData = {
    email: user.email || "",
    displayName: user.displayName || "",
    connectedAt: serverTimestamp(),
  };

  state.connectedListener = onValue(ref(database, ".info/connected"), async (snapshot) => {
    if (snapshot.val() !== true || state.user?.uid !== user.uid) return;
    try {
      await onDisconnect(connectionRef).set({ ...state.presenceData, online: false });
      await set(connectionRef, { ...state.presenceData, online: true });
    } catch (error) {
      showDatabaseError(error);
    }
  }, showDatabaseError);
}

async function updateAuthState(user) {
  stopDataListeners();
  state.user = user;
  state.memberProfiles = {};
  state.presence = {};
  state.orders = {};
  state.role = null;
  state.activeView = null;

  if (!user) {
    elements.dashboard.hidden = true;
    elements.authScreen.hidden = false;
    elements.membersNav.hidden = true;
    elements.views.forEach((view) => { view.hidden = view.dataset.viewPanel !== "overview"; });
    state.isFounder = false;
    state.activeView = null;
    document.title = "LogiStock | Accès";
    return;
  }

  state.isFounder = user.email?.trim().toLowerCase() === FOUNDER_EMAIL;
  elements.authScreen.hidden = true;
  elements.dashboard.hidden = false;
  elements.logoutMessage.textContent = "";
  elements.workspaceMessage.textContent = "";
  elements.membersNav.hidden = !state.isFounder;
  document.title = "LogiStock | Tableau de bord";

  const firstName = (user.displayName || user.email || "Utilisateur").split(/\s+/)[0];
  document.querySelector("#welcome-title").textContent = `Bonjour, ${firstName}`;
  document.querySelector("#user-initial").textContent = firstName.charAt(0).toUpperCase();
  if (state.isFounder) selectView("overview");
  else refreshNavigation();

  if (state.isFounder) startFounderSubscriptions();
  else startMemberRoleSubscription(user);
  startOrderSubscription();
  startPresence(user);

  try {
    await set(ref(database, `members/${user.uid}/profile`), {
      email: user.email || "",
      displayName: user.displayName || "",
    });
  } catch (error) {
    if (state.user?.uid === user.uid) showDatabaseError(error);
  }
}

elements.navButtons.forEach((button) => {
  button.addEventListener("click", () => selectView(button.dataset.view));
});

elements.logout.addEventListener("click", async () => {
  elements.logout.disabled = true;
  elements.logout.textContent = "Déconnexion…";
  elements.logoutMessage.textContent = "";

  let presenceError = "";
  try {
    await stopPresence();
  } catch (error) {
    presenceError = getDatabaseErrorMessage(error);
  }

  try {
    await signOut(auth);
    elements.message.textContent = presenceError;
  } catch (error) {
    elements.logoutMessage.textContent = getAuthErrorMessage(error);
  } finally {
    elements.logout.disabled = false;
    elements.logout.textContent = "Se déconnecter";
  }
});

onAuthStateChanged(auth, (user) => {
  void updateAuthState(user);
});
