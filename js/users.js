// ==========================================
// TAWASOL | User Search & Friend Requests
// Version 2.2
// Added: Friend Request + Accepted Notifications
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
    getDocs,
    doc,
    getDoc,
    updateDoc,
    deleteDoc,
    serverTimestamp,
    writeBatch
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
let currentUserProfile = null;
let searchNumber = 0;

// ==========================================
// STYLES
// ==========================================

function addFriendStyles() {
    if (document.getElementById("friendSearchStyles")) return;

    const style = document.createElement("style");
    style.id = "friendSearchStyles";

    style.textContent = `
        .search-user {
            display: flex;
            align-items: center;
            gap: 10px;
            flex-wrap: wrap;
        }

        .search-user-info {
            flex: 1;
        }

        .friend-actions {
            display: flex;
            align-items: center;
            gap: 6px;
            flex-wrap: wrap;
        }

        .friend-button {
            border: none;
            border-radius: 8px;
            padding: 8px 11px;
            font-family: inherit;
            font-size: 12px;
            font-weight: bold;
            cursor: pointer;
        }

        .friend-button:disabled {
            opacity: .55;
            cursor: not-allowed;
        }

        .friend-add {
            background: #1769e0;
            color: white;
        }

        .friend-cancel {
            background: #fff0e0;
            color: #a65c00;
        }

        .friend-accept {
            background: #e5f8ed;
            color: #168044;
        }

        .friend-reject {
            background: #ffe8e8;
            color: #c62828;
        }

        .friend-status {
            font-size: 12px;
            font-weight: bold;
            color: #168044;
            padding: 7px;
        }

        .friend-error {
            font-size: 12px;
            color: #c62828;
            margin-top: 5px;
            width: 100%;
        }
    `;

    document.head.appendChild(style);
}

// ==========================================
// HELPERS
// ==========================================

function getInitial(name) {
    return (name || "ت").trim().charAt(0).toUpperCase();
}

function getPagesBasePath() {
    return window.location.pathname.includes("/pages/") ? "" : "pages/";
}

async function getCurrentActorName() {
    if (currentUserProfile?.name) {
        return currentUserProfile.name;
    }

    if (currentUser?.uid) {
        try {
            const snap = await getDoc(doc(db, "users", currentUser.uid));
            if (snap.exists()) {
                currentUserProfile = snap.data();
                if (currentUserProfile.name) {
                    return currentUserProfile.name;
                }
            }
        } catch (error) {
            console.warn("Actor profile fetch fallback:", error);
        }
    }

    return currentUser?.displayName || "مستخدم تواصل";
}

function openSearch() {
    if (!overlay) return;
    overlay.hidden = false;
    setTimeout(() => {
        searchInput?.focus();
    }, 100);
}

function closeSearch() {
    if (overlay) {
        overlay.hidden = true;
    }
}

function showStatus(message) {
    if (searchStatus) {
        searchStatus.textContent = message;
    }
}

function getRequestId(senderId, receiverId) {
    return senderId + "_" + receiverId;
}

// ==========================================
// FRIENDSHIP STATUS
// ==========================================

async function getFriendshipStatus(targetUid) {
    const outgoingId = getRequestId(currentUser.uid, targetUid);
    const incomingId = getRequestId(targetUid, currentUser.uid);

    const outgoingRef = doc(db, "friendRequests", outgoingId);
    const incomingRef = doc(db, "friendRequests", incomingId);

    const [outgoingSnapshot, incomingSnapshot] = await Promise.all([
        getDoc(outgoingRef),
        getDoc(incomingRef)
    ]);

    const outgoing = outgoingSnapshot.exists() ? outgoingSnapshot.data() : null;
    const incoming = incomingSnapshot.exists() ? incomingSnapshot.data() : null;

    if (
        (outgoing && outgoing.status === "accepted") ||
        (incoming && incoming.status === "accepted")
    ) {
        return { type: "friends", outgoing, incoming, outgoingRef, incomingRef };
    }

    if (outgoing && outgoing.status === "pending") {
        return { type: "sent", outgoing, incoming, outgoingRef, incomingRef };
    }

    if (incoming && incoming.status === "pending") {
        return { type: "received", outgoing, incoming, outgoingRef, incomingRef };
    }

    return { type: "none", outgoing, incoming, outgoingRef, incomingRef };
}

// ==========================================
// BUTTON HELPER
// ==========================================

function createFriendButton(text, className, action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "friend-button " + className;
    button.textContent = text;
    button.addEventListener("click", action);
    return button;
}

// ==========================================
// SEND FRIEND REQUEST + NOTIFICATION
// ==========================================

async function sendFriendRequest(targetUid, button, refresh) {
    if (!currentUser || targetUid === currentUser.uid) return;

    button.disabled = true;
    button.textContent = "جارٍ الإرسال...";

    try {
        const state = await getFriendshipStatus(targetUid);

        if (state.type !== "none") {
            await refresh();
            return;
        }

        if (state.outgoing && state.outgoing.status === "rejected") {
            await deleteDoc(state.outgoingRef);
        }

        if (state.incoming && state.incoming.status === "rejected") {
            await deleteDoc(state.incomingRef);
        }

        const actorName = await getCurrentActorName();
        const requestId = getRequestId(currentUser.uid, targetUid);
        const requestRef = doc(db, "friendRequests", requestId);
        const notificationRef = doc(collection(db, "notifications"));
        const basePath = getPagesBasePath();

        const batch = writeBatch(db);

        batch.set(requestRef, {
            senderId: currentUser.uid,
            receiverId: targetUid,
            status: "pending",
            createdAt: serverTimestamp()
        });

        batch.set(notificationRef, {
            senderId: currentUser.uid,
            senderName: actorName,
            recipientId: targetUid,
            type: "friend_request",
            text: "لديك طلب صداقة جديد من " + actorName,
            link: basePath + "friends.html",
            entityId: requestId,
            read: false,
            createdAt: serverTimestamp()
        });

        await batch.commit();
        await refresh();
    } catch (error) {
        console.error("Send Friend Request Error:", error);
        button.disabled = false;
        button.textContent = "➕ إضافة صديق";

        alert(
            error.code === "permission-denied"
                ? "تم رفض العملية. تحقق من صلاحيات Firestore."
                : "تعذر إرسال طلب الصداقة والإشعار. حاول مرة أخرى."
        );
    }
}

// ==========================================
// CANCEL FRIEND REQUEST
// ==========================================

async function cancelFriendRequest(targetUid, button, refresh) {
    button.disabled = true;
    button.textContent = "جارٍ الإلغاء...";

    try {
        const requestId = getRequestId(currentUser.uid, targetUid);
        await deleteDoc(doc(db, "friendRequests", requestId));
        await refresh();
    } catch (error) {
        console.error("Cancel Request Error:", error);
        button.disabled = false;
        button.textContent = "⏳ إلغاء الطلب";
        alert("تعذر إلغاء طلب الصداقة.");
    }
}

// ==========================================
// ACCEPT REQUEST + NOTIFICATION
// ==========================================

async function acceptFriendRequest(targetUid, button, refresh) {
    button.disabled = true;
    button.textContent = "جارٍ القبول...";

    try {
        const actorName = await getCurrentActorName();
        const requestId = getRequestId(targetUid, currentUser.uid);
        const requestRef = doc(db, "friendRequests", requestId);
        const notificationRef = doc(collection(db, "notifications"));
        const basePath = getPagesBasePath();

        const batch = writeBatch(db);

        batch.update(requestRef, {
            status: "accepted",
            acceptedAt: serverTimestamp()
        });

        batch.set(notificationRef, {
            senderId: currentUser.uid,
            senderName: actorName,
            recipientId: targetUid,
            type: "friend_accepted",
            text: actorName + " قبل طلب صداقتك",
            link: basePath + "user-profile.html?uid=" + encodeURIComponent(currentUser.uid),
            entityId: requestId,
            read: false,
            createdAt: serverTimestamp()
        });

        await batch.commit();
        await refresh();
    } catch (error) {
        console.error("Accept Request Error:", error);
        button.disabled = false;
        button.textContent = "✓ قبول";
        alert("تعذر قبول طلب الصداقة.");
    }
}

// ==========================================
// REJECT REQUEST
// ==========================================

async function rejectFriendRequest(targetUid, button, refresh) {
    button.disabled = true;
    button.textContent = "جارٍ الرفض...";

    try {
        const requestId = getRequestId(targetUid, currentUser.uid);
        await updateDoc(doc(db, "friendRequests", requestId), {
            status: "rejected"
        });
        await refresh();
    } catch (error) {
        console.error("Reject Request Error:", error);
        button.disabled = false;
        button.textContent = "رفض";
        alert("تعذر رفض طلب الصداقة.");
    }
}

// ==========================================
// FRIENDSHIP UI
// ==========================================

async function renderFriendActions(targetUid, actionsContainer) {
    actionsContainer.replaceChildren();

    const loading = document.createElement("span");
    loading.className = "friend-status";
    loading.textContent = "جارٍ التحقق...";
    actionsContainer.appendChild(loading);

    try {
        const state = await getFriendshipStatus(targetUid);
        actionsContainer.replaceChildren();

        const refresh = () => renderFriendActions(targetUid, actionsContainer);

        if (state.type === "friends") {
            const status = document.createElement("span");
            status.className = "friend-status";
            status.textContent = "✓ صديقان";

            const removeButton = createFriendButton(
                "إزالة الصداقة",
                "friend-reject",
                async () => {
                    if (!confirm("هل تريد إزالة هذه الصداقة؟")) return;

                    removeButton.disabled = true;
                    removeButton.textContent = "جارٍ الإزالة...";

                    try {
                        const currentState = await getFriendshipStatus(targetUid);
                        const acceptedRef =
                            currentState.outgoing && currentState.outgoing.status === "accepted"
                                ? currentState.outgoingRef
                                : currentState.incomingRef;

                        await deleteDoc(acceptedRef);
                        await refresh();
                    } catch (error) {
                        console.error("Remove Friend Error:", error);
                        alert("تعذر إزالة الصداقة.");
                        removeButton.disabled = false;
                        removeButton.textContent = "إزالة الصداقة";
                    }
                }
            );

            actionsContainer.append(status, removeButton);
            return;
        }

        if (state.type === "sent") {
            const button = createFriendButton(
                "⏳ إلغاء الطلب",
                "friend-cancel",
                (event) => cancelFriendRequest(targetUid, event.currentTarget, refresh)
            );
            actionsContainer.appendChild(button);
            return;
        }

        if (state.type === "received") {
            const acceptButton = createFriendButton(
                "✓ قبول",
                "friend-accept",
                (event) => acceptFriendRequest(targetUid, event.currentTarget, refresh)
            );

            const rejectButton = createFriendButton(
                "رفض",
                "friend-reject",
                (event) => rejectFriendRequest(targetUid, event.currentTarget, refresh)
            );

            actionsContainer.append(acceptButton, rejectButton);
            return;
        }

        const addButton = createFriendButton(
            "➕ إضافة صديق",
            "friend-add",
            (event) => sendFriendRequest(targetUid, event.currentTarget, refresh)
        );
        actionsContainer.appendChild(addButton);
    } catch (error) {
        console.error("Friendship Status Error:", error);
        actionsContainer.replaceChildren();

        const errorText = document.createElement("span");
        errorText.className = "friend-error";
        errorText.textContent = "تعذر تحميل حالة الصداقة.";
        actionsContainer.appendChild(errorText);
    }
}

// ==========================================
// CREATE USER CARD
// ==========================================

function createUserCard(uid, data) {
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
    username.textContent = data.username ? "@" + data.username : "مستخدم تواصل";

    info.append(name, username);

    const actions = document.createElement("div");
    actions.className = "friend-actions";

    card.append(avatar, info, actions);
    renderFriendActions(uid, actions);

    return card;
}

// ==========================================
// SEARCH USERS
// ==========================================

async function searchUsers(term) {
    if (!currentUser || !searchResults) return;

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

        const [usernameSnapshot, nameSnapshot] = await Promise.all([
            getDocs(usernameQuery),
            getDocs(nameQuery)
        ]);

        if (currentSearch !== searchNumber) return;

        const users = new Map();

        usernameSnapshot.forEach((userDocument) => {
            const data = userDocument.data();
            if (data.status === "active" && userDocument.id !== currentUser.uid) {
                users.set(userDocument.id, data);
            }
        });

        nameSnapshot.forEach((userDocument) => {
            const data = userDocument.data();
            if (data.status === "active" && userDocument.id !== currentUser.uid) {
                users.set(userDocument.id, data);
            }
        });

        if (users.size === 0) {
            showStatus("لم نعثر على مستخدمين بهذه البيانات.");
            return;
        }

        showStatus("نتائج البحث: " + users.size);

        users.forEach((data, uid) => {
            const card = createUserCard(uid, data);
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
        const term = searchInput ? searchInput.value.trim() : "";
        searchUsers(term);
    });
}

// ==========================================
// AUTHENTICATION
// ==========================================

addFriendStyles();

onAuthStateChanged(auth, async (user) => {
    currentUser = user;
    currentUserProfile = null;

    if (!user && overlay) {
        overlay.hidden = true;
        return;
    }

    if (user) {
        try {
            const snap = await getDoc(doc(db, "users", user.uid));
            if (snap.exists()) {
                currentUserProfile = snap.data();
            }
        } catch (error) {
            console.warn("Profile preload failed:", error);
        }
    }
});
 
