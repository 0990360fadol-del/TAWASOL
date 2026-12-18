// ==========================================
// TAWASOL | Messages List
// Version 1.0
// ==========================================

import { auth, db } from "./firebase.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import {
    collection,
    query,
    where,
    onSnapshot,
    doc,
    getDoc
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// ELEMENTS
const messagesList = document.getElementById("messagesList");

// STATE
let currentUser = null;
let unsubscribeConversations = null;
let renderNumber = 0;

// HELPERS
function showState(message, isError = false) {
    messagesList.replaceChildren();

    const box = document.createElement("div");

    box.className = isError
        ? "messages-state error"
        : "messages-state";

    box.textContent = message;

    messagesList.appendChild(box);
}

function getInitial(name) {
    return (name || "ت").trim().charAt(0).toUpperCase();
}

function getTime(timestamp) {
    if (!timestamp || typeof timestamp.toDate !== "function") {
        return "";
    }

    return timestamp.toDate().toLocaleString("ar", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function stopListener() {
    if (unsubscribeConversations) {
        unsubscribeConversations();
        unsubscribeConversations = null;
    }
}

// CREATE CONVERSATION CARD
function createConversationCard(conversation, friendData) {

    const card = document.createElement("a");

    card.className = "conversation-card";

    card.href =
        "chat.html?id=" +
        encodeURIComponent(conversation.id);

    // AVATAR
    const avatar = document.createElement("div");

    avatar.className = "conversation-avatar";

    if (friendData.photoURL) {

        const image = document.createElement("img");

        image.src = friendData.photoURL;
        image.alt = friendData.name || "صورة الصديق";

        image.onerror = () => {
            avatar.replaceChildren();
            avatar.textContent = getInitial(friendData.name);
        };

        avatar.appendChild(image);

    } else {

        avatar.textContent = getInitial(friendData.name);

    }

    // INFORMATION
    const info = document.createElement("div");

    info.className = "conversation-info";

    const name = document.createElement("strong");

    name.textContent =
        friendData.name || "مستخدم تواصل";

    const lastMessage = document.createElement("div");

    lastMessage.className = "conversation-last-message";

    const messageText = conversation.lastMessage || "";

    lastMessage.textContent =
        messageText || "ابدأ المحادثة الآن";

    info.append(name, lastMessage);

    // TIME
    const meta = document.createElement("div");

    meta.className = "conversation-meta";

    const time = document.createElement("span");

    time.className = "conversation-time";

    time.textContent = getTime(
        conversation.lastMessageAt
    );

    meta.appendChild(time);

    card.append(avatar, info, meta);

    return card;
}

// RENDER CONVERSATIONS
async function renderConversations(snapshot) {

    const thisRender = ++renderNumber;

    if (snapshot.empty) {

        showState(
            "💬 لا توجد لديك محادثات حتى الآن.\nابدأ محادثة مع أحد أصدقائك!"
        );

        return;
    }

    showState("جارٍ تحميل المحادثات...");

    try {

        const conversations = snapshot.docs.map((item) => ({
            id: item.id,
            ...item.data()
        }));

        // ترتيب المحادثات محلياً
        conversations.sort((a, b) => {

            const timeA = a.lastMessageAt?.toMillis?.() || 0;
            const timeB = b.lastMessageAt?.toMillis?.() || 0;

            return timeB - timeA;

        });

        const cards = await Promise.all(

            conversations.map(async (conversation) => {

                const participants = conversation.participants || [];

                const friendUid = participants.find(
                    uid => uid !== currentUser.uid
                );

                if (!friendUid) {
                    return null;
                }

                const friendSnapshot = await getDoc(
                    doc(db, "users", friendUid)
                );

                if (!friendSnapshot.exists()) {
                    return null;
                }

                const friendData = friendSnapshot.data();

                if (friendData.status !== "active") {
                    return null;
                }

                return createConversationCard(
                    conversation,
                    friendData
                );

            })

        );

        if (thisRender !== renderNumber) {
            return;
        }

        messagesList.replaceChildren();

        const validCards = cards.filter(Boolean);

        if (validCards.length === 0) {

            showState("لا توجد محادثات متاحة حالياً.");

            return;
        }

        validCards.forEach(card => {
            messagesList.appendChild(card);
        });

    } catch (error) {

        console.error("Render Conversations Error:", error);

        if (thisRender !== renderNumber) {
            return;
        }

        showState(
            "تعذر تحميل المحادثات. حاول تحديث الصفحة.",
            true
        );

    }
}

// LISTEN TO CONVERSATIONS
function listenToConversations() {

    stopListener();

    showState("جارٍ تحميل المحادثات...");

    const conversationsQuery = query(
        collection(db, "conversations"),
        where("participants", "array-contains", currentUser.uid)
    );

    unsubscribeConversations = onSnapshot(

        conversationsQuery,

        (snapshot) => {
            renderConversations(snapshot);
        },

        (error) => {

            console.error(
                "Conversations Listener Error:",
                error
            );

            showState(
                error.code === "permission-denied"
                    ? "ليس لديك صلاحية الوصول إلى المحادثات."
                    : "تعذر الاتصال بالمحادثات. تحقق من الإنترنت.",
                true
            );

        }

    );

}

// AUTHENTICATION
onAuthStateChanged(auth, (user) => {

    currentUser = user;

    if (!user) {

        stopListener();

        window.location.href = "login.html";

        return;
    }

    listenToConversations();

});

// CLEANUP
window.addEventListener("pagehide", stopListener);
