// ==========================================
// TAWASOL | User Search
// Version 1.0
// ==========================================

import { auth, db } from "./firebase.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import {
    collection,
    query,
    orderBy,
    startAt,
    endAt,
    limit,
    getDocs
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// ==========================================
// ELEMENTS
// ==========================================

const openButton = document.getElementById("searchOpenButton");
const closeButton = document.getElementById("searchCloseButton");

const overlay = document.getElementById("searchOverlay");
const searchForm = document.getElementById("userSearchForm");
const searchInput = document.getElementById("userSearchInput");

const searchStatus = document.getElementById("searchStatus");
const searchResults = document.getElementById("searchResults");

// ==========================================
// STATE
// ==========================================

let currentUser = null;
let searchNumber = 0;

// ==========================================
// HELPERS
// ==========================================

function getInitial(name) {
    return (name || "ت").trim().charAt(0).toUpperCase();
}

function openSearch() {

    overlay.hidden = false;

    setTimeout(() => {
        searchInput.focus();
    }, 100);
}

function closeSearch() {

    overlay.hidden = true;
}

function showStatus(message) {

    searchStatus.textContent = message;
}

function createUserCard(data) {

    const card = document.createElement("div");
    card.className = "search-user";

    const avatar = document.createElement("div");
    avatar.className = "search-user-avatar";

    if (data.photoURL) {

        const image = document.createElement("img");

        image.src = data.photoURL;
        image.alt = data.name || "صورة المستخدم";

        image.onerror = () => {
            avatar.textContent = getInitial(data.name);
        };

        avatar.appendChild(image);

    } else {

        avatar.textContent = getInitial(data.name);
    }

    const info = document.createElement("div");
    info.className = "search-user-info";

    const name = document.createElement("strong");
    name.textContent = data.name || "مستخدم تواصل";

    const username = document.createElement("span");
    username.textContent = data.username
        ? "@" + data.username
        : "مستخدم تواصل";

    info.append(name, username);

    card.append(avatar, info);

    return card;
}

// ==========================================
// SEARCH USERS
// ==========================================

async function searchUsers(term) {

    const currentSearch = ++searchNumber;

    searchResults.replaceChildren();

    if (term.length < 2) {

        showStatus("اكتب حرفين على الأقل للبحث.");
        return;
    }

    showStatus("جارٍ البحث عن المستخدمين...");

    try {

        const usersRef = collection(db, "users");

        const usernameQuery = query(
            usersRef,
            orderBy("username"),
            startAt(term.toLowerCase()),
            endAt(term.toLowerCase() + "\uf8ff"),
            limit(15)
        );

        const nameQuery = query(
            usersRef,
            orderBy("name"),
            startAt(term),
            endAt(term + "\uf8ff"),
            limit(15)
        );

        const [usernameSnapshot, nameSnapshot] =
            await Promise.all([
                getDocs(usernameQuery),
                getDocs(nameQuery)
            ]);

        if (currentSearch !== searchNumber) return;

        const users = new Map();

        usernameSnapshot.forEach((userDocument) => {

            const data = userDocument.data();

            if (
                data.status === "active" &&
                userDocument.id !== currentUser.uid
            ) {
                users.set(userDocument.id, data);
            }
        });

        nameSnapshot.forEach((userDocument) => {

            const data = userDocument.data();

            if (
                data.status === "active" &&
                userDocument.id !== currentUser.uid
            ) {
                users.set(userDocument.id, data);
            }
        });

        if (users.size === 0) {

            showStatus("لم نعثر على مستخدمين بهذه البيانات.");
            return;
        }

        showStatus("نتائج البحث: " + users.size);

        users.forEach((data) => {

            const card = createUserCard(data);

            searchResults.appendChild(card);
        });

    } catch (error) {

        console.error("User Search Error:", error);

        if (currentSearch !== searchNumber) return;

        showStatus(
            error.code === "permission-denied"
                ? "ليس لديك إذن للبحث عن المستخدمين."
                : "تعذر تنفيذ البحث. تحقق من اتصال الإنترنت."
        );
    }
}

// ==========================================
// EVENTS
// ==========================================

if (openButton) {
    openButton.addEventListener("click", openSearch);
}

if (closeButton) {
    closeButton.addEventListener("click", closeSearch);
}

if (overlay) {

    overlay.addEventListener("click", (event) => {

        if (event.target === overlay) {
            closeSearch();
        }
    });
}

document.addEventListener("keydown", (event) => {

    if (event.key === "Escape" && overlay && !overlay.hidden) {
        closeSearch();
    }
});

if (searchForm) {

    searchForm.addEventListener("submit", (event) => {

        event.preventDefault();

        const term = searchInput.value.trim();

        searchUsers(term);
    });
}

// ==========================================
// AUTHENTICATION
// ==========================================

onAuthStateChanged(auth, (user) => {

    currentUser = user;

    if (!user && overlay) {
        overlay.hidden = true;
    }
});
