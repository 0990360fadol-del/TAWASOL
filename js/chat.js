// ==========================================
// TAWASOL | Private Chat
// Version 1.1
// Real-time Messaging + Notifications + Batch Read
// ==========================================

import { auth, db } from "./firebase.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import {
    doc,
    getDoc,
    collection,
    query,
    orderBy,
    limitToLast,
    onSnapshot,
    writeBatch,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// ==========================================
// ELEMENTS
// ==========================================

const chatLoading = document.getElementById("chatLoading");
const chatError = document.getElementById("chatError");

const chatHeaderAvatar =
    document.getElementById("chatHeaderAvatar");

const chatHeaderName =
    document.getElementById("chatHeaderName");

const chatHeaderUsername =
    document.getElementById("chatHeaderUsername");

const chatMessages =
    document.getElementById("chatMessages");

const chatForm =
    document.getElementById("chatForm");

const messageInput =
    document.getElementById("messageInput");

const sendButton =
    document.getElementById("sendButton");

// ==========================================
// STATE
// ==========================================

let currentUser = null;
let currentUserProfile = null;
let friendUid = null;
let conversationId = null;

let unsubscribeMessages = null;
let isSending = false;

const markingRead = new Set();

// ==========================================
// HELPERS
// ==========================================

function showError(message) {
    chatLoading.hidden = true;
    chatError.hidden = false;
    chatError.textContent = message;
}

function hideLoading() {
    chatLoading.hidden = true;
}

function getInitial(name) {
    return (name || "ت").trim().charAt(0).toUpperCase();
}

function formatTime(timestamp) {
    if (!timestamp || typeof timestamp.toDate !== "function") {
        return "";
    }

    return timestamp.toDate().toLocaleTimeString("ar-EG", {
        hour: "2-digit",
        minute: "2-digit"
    });
}

function scrollToBottom() {
    requestAnimationFrame(() => {
        chatMessages.scrollTop =
            chatMessages.scrollHeight;
    });
}

function stopMessageListener() {
    if (unsubscribeMessages) {
        unsubscribeMessages();
        unsubscribeMessages = null;
    }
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

// ==========================================
// LOAD FRIEND PROFILE
// ==========================================

async function loadFriendProfile() {
    const userRef = doc(db, "users", friendUid);
    const snapshot = await getDoc(userRef);

    if (!snapshot.exists()) {
        throw new Error("FRIEND_NOT_FOUND");
    }

    const data = snapshot.data();

    if (data.status !== "active") {
        throw new Error("FRIEND_NOT_ACTIVE");
    }

    chatHeaderName.textContent = data.name || "مستخدم تواصل";
    chatHeaderUsername.textContent = data.username
        ? "@" + data.username
        : "عضو في تواصل";

    chatHeaderAvatar.replaceChildren();

    if (data.photoURL) {
        const image = document.createElement("img");
        image.src = data.photoURL;
        image.alt = data.name || "صورة الصديق";

        image.onerror = () => {
            chatHeaderAvatar.replaceChildren();
            chatHeaderAvatar.textContent = getInitial(data.name);
        };

        chatHeaderAvatar.appendChild(image);
    } else {
        chatHeaderAvatar.textContent = getInitial(data.name);
    }
}

// ==========================================
// LOAD CONVERSATION
// ==========================================

async function loadConversation() {
    const params = new URLSearchParams(window.location.search);
    conversationId = params.get("id");

    if (!conversationId) {
        throw new Error("INVALID_CONVERSATION");
    }

    const conversationRef = doc(db, "conversations", conversationId);
    const snapshot = await getDoc(conversationRef);

    if (!snapshot.exists()) {
        throw new Error("CONVERSATION_NOT_FOUND");
    }

    const data = snapshot.data();
    const participants = data.participants;

    if (
        !Array.isArray(participants) ||
        participants.length !== 2 ||
        !participants.includes(currentUser.uid)
    ) {
        throw new Error("NOT_CONVERSATION_MEMBER");
    }

    friendUid = participants.find((uid) => uid !== currentUser.uid);

    if (!friendUid) {
        throw new Error("INVALID_FRIEND");
    }

    const expectedParticipants = [currentUser.uid, friendUid].sort();
    const expectedId = expectedParticipants[0] + "_" + expectedParticipants[1];

    if (conversationId !== expectedId) {
        throw new Error("INVALID_CONVERSATION");
    }

    await loadFriendProfile();
    return conversationRef;
}

// ==========================================
// MARK RECEIVED MESSAGES AS READ (BATCHED)
// ==========================================

async function markMessagesAsRead(messages) {
    const unreadMessages = messages.filter((item) => {
        const data = item.data();
        return (
            data.senderId !== currentUser.uid &&
            data.read === false &&
            !markingRead.has(item.id)
        );
    });

    if (unreadMessages.length === 0) return;

    unreadMessages.forEach((item) => markingRead.add(item.id));

    try {
        const batch = writeBatch(db);
        unreadMessages.forEach((item) => {
            batch.update(item.ref, { read: true });
        });
        await batch.commit();
    } catch (error) {
        unreadMessages.forEach((item) => markingRead.delete(item.id));
        console.error("Mark Messages Read Error:", error);
    }
}

// ==========================================
// RENDER MESSAGE
// ==========================================

function createMessageElement(data) {
    const message = document.createElement("div");

    message.className =
        "chat-message " +
        (data.senderId === currentUser.uid ? "sent" : "received");

    const text = document.createElement("div");
    text.textContent = data.text || "";

    const time = document.createElement("span");
    time.className = "message-time";
    time.textContent = formatTime(data.createdAt);

    message.append(text, time);
    return message;
}

// ==========================================
// LISTEN TO MESSAGES
// ==========================================

function listenToMessages() {
    stopMessageListener();

    const messagesRef = collection(
        db,
        "conversations",
        conversationId,
        "messages"
    );

    const messagesQuery = query(
        messagesRef,
        orderBy("createdAt", "asc"),
        limitToLast(100)
    );

    unsubscribeMessages = onSnapshot(
        messagesQuery,
        (snapshot) => {
            chatError.hidden = true;
            hideLoading();
            chatMessages.replaceChildren();

            if (snapshot.empty) {
                const empty = document.createElement("div");
                empty.className = "chat-status";
                empty.textContent = "ابدأ المحادثة وأرسل أول رسالة 💙";
                chatMessages.appendChild(empty);
            } else {
                snapshot.docs.forEach((item) => {
                    const messageElement = createMessageElement(item.data());
                    chatMessages.appendChild(messageElement);
                });

                markMessagesAsRead(snapshot.docs);
            }

            scrollToBottom();
        },
        (error) => {
            console.error("Messages Listener Error:", error);
            showError(
                error.code === "permission-denied"
                    ? "ليس لديك صلاحية الوصول إلى هذه المحادثة."
                    : "تعذر تحميل الرسائل. تحقق من اتصال الإنترنت."
            );
        }
    );
}

// ==========================================
// SEND MESSAGE + NOTIFICATION
// ==========================================

async function sendMessage(event) {
    event.preventDefault();

    if (!currentUser || !conversationId || !friendUid || isSending) {
        return;
    }

    const text = messageInput.value.trim();
    if (!text) return;

    if (text.length > 2000) {
        alert("الرسالة يجب ألا تتجاوز 2000 حرف.");
        return;
    }

    isSending = true;
    sendButton.disabled = true;
    sendButton.textContent = "جارٍ الإرسال...";

    const conversationRef = doc(db, "conversations", conversationId);
    const messageRef = doc(
        collection(db, "conversations", conversationId, "messages")
    );
    const notificationRef = doc(collection(db, "notifications"));

    try {
        const actorName = await getCurrentActorName();
        const snippet = text.length > 70 ? text.slice(0, 70) + "..." : text;

        const batch = writeBatch(db);

        batch.set(messageRef, {
            senderId: currentUser.uid,
            text: text,
            createdAt: serverTimestamp(),
            read: false
        });

        batch.update(conversationRef, {
            lastMessage: text,
            lastMessageAt: serverTimestamp(),
            lastSenderId: currentUser.uid
        });

        if (friendUid !== currentUser.uid) {
            batch.set(notificationRef, {
                senderId: currentUser.uid,
                senderName: actorName,
                recipientId: friendUid,
                type: "message",
                text: `رسالة جديدة من ${actorName}: "${snippet}"`,
                link: `chat.html?id=${encodeURIComponent(conversationId)}`,
                entityId: conversationId,
                read: false,
                createdAt: serverTimestamp()
            });
        }

        await batch.commit();

        messageInput.value = "";
        messageInput.style.height = "auto";
        messageInput.focus();
    } catch (error) {
        console.error("Send Message Error:", error);
        alert(
            error.code === "permission-denied"
                ? "تعذر إرسال الرسالة. تحقق من صلاحيات المحادثة."
                : "فشل إرسال الرسالة. حاول مرة أخرى."
        );
    } finally {
        isSending = false;
        sendButton.disabled = false;
        sendButton.textContent = "إرسال";
    }
}

// ==========================================
// TEXTAREA CONTROLS
// ==========================================

messageInput.addEventListener("input", () => {
    messageInput.style.height = "auto";
    messageInput.style.height =
        Math.min(messageInput.scrollHeight, 100) + "px";
});

messageInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        chatForm.requestSubmit();
    }
});

chatForm.addEventListener("submit", sendMessage);

// ==========================================
// AUTHENTICATION
// ==========================================

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        stopMessageListener();
        window.location.href = "login.html";
        return;
    }

    currentUser = user;
    currentUserProfile = null;

    try {
        const profileSnap = await getDoc(doc(db, "users", user.uid));
        if (profileSnap.exists()) {
            currentUserProfile = profileSnap.data();
        }

        await loadConversation();
        listenToMessages();
    } catch (error) {
        console.error("Chat Initialization Error:", error);

        if (error.code === "permission-denied") {
            showError("ليس لديك صلاحية فتح هذه المحادثة.");
        } else if (error.message === "CONVERSATION_NOT_FOUND") {
            showError("المحادثة غير موجودة.");
        } else if (error.message === "FRIEND_NOT_FOUND") {
            showError("تعذر العثور على حساب الصديق.");
        } else if (error.message === "FRIEND_NOT_ACTIVE") {
            showError("حساب الصديق غير متاح حالياً.");
        } else {
            showError("تعذر فتح المحادثة. تأكد من صحة الرابط.");
        }
    }
});

// ==========================================
// CLEANUP
// ==========================================

window.addEventListener("pagehide", stopMessageListener);
 
