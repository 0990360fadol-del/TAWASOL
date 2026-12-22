// ==========================================
// TAWASOL | Private Chat
// Version 1.0
// ==========================================

import { auth, db } from "./firebase.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import {
    collection,
    doc,
    getDoc,
    getDocs,
    query,
    where,
    orderBy,
    limit,
    onSnapshot,
    writeBatch,
    serverTimestamp,
    updateDoc
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";


// ==========================================
// HTML ELEMENTS
// ==========================================

const chatLoading = document.getElementById("chatLoading");
const chatError = document.getElementById("chatError");

const chatHeaderAvatar = document.getElementById("chatHeaderAvatar");
const chatHeaderName = document.getElementById("chatHeaderName");
const chatHeaderUsername = document.getElementById("chatHeaderUsername");

const chatMessages = document.getElementById("chatMessages");

const chatForm = document.getElementById("chatForm");
const messageInput = document.getElementById("messageInput");
const sendButton = document.getElementById("sendButton");


// ==========================================
// VARIABLES
// ==========================================

let currentUser = null;
let conversationId = null;
let friendUid = null;

let unsubscribeMessages = null;
let sendingMessage = false;

const readRequests = new Set();


// ==========================================
// URL
// ==========================================

const params = new URLSearchParams(window.location.search);

conversationId = params.get("id");


// ==========================================
// HELPERS
// ==========================================

function showError(message) {
    chatError.textContent = message;
    chatError.style.display = "block";
}

function hideLoading() {
    chatLoading.style.display = "none";
}

function formatTime(timestamp) {

    if (!timestamp || typeof timestamp.toDate !== "function") {
        return "";
    }

    return timestamp.toDate().toLocaleTimeString("ar", {
        hour: "2-digit",
        minute: "2-digit"
    });
}

function scrollToBottom() {

    window.requestAnimationFrame(() => {
        window.scrollTo({
            top: document.body.scrollHeight,
            behavior: "smooth"
        });
    });
}


// ==========================================
// LOAD FRIEND INFORMATION
// ==========================================

async function loadFriendInfo() {

    const userRef = doc(db, "users", friendUid);

    const userSnapshot = await getDoc(userRef);

    if (!userSnapshot.exists()) {
        throw new Error("تعذر العثور على بيانات الصديق.");
    }

    const friend = userSnapshot.data();

    chatHeaderName.textContent = friend.name || "مستخدم تواصل";

    chatHeaderUsername.textContent =
        friend.username ? "@" + friend.username : "صديقك على تواصل";

    if (friend.photoURL) {

        const image = document.createElement("img");

        image.src = friend.photoURL;
        image.alt = "";

        chatHeaderAvatar.replaceChildren(image);

    } else {

        chatHeaderAvatar.textContent =
            (friend.name || "ت").trim().charAt(0) || "ت";
    }
}


// ==========================================
// RENDER MESSAGE
// ==========================================

function renderMessage(messageData) {

    const isMine = messageData.senderId === currentUser.uid;

    const row = document.createElement("div");

    row.className = "message-row " +
        (isMine ? "mine" : "theirs");

    const bubble = document.createElement("div");

    bubble.className = "message-bubble";

    const messageText = document.createElement("div");

    messageText.textContent = messageData.text || "";

    const time = document.createElement("span");

    time.className = "message-time";
    time.textContent = formatTime(messageData.createdAt);

    bubble.appendChild(messageText);
    bubble.appendChild(time);

    row.appendChild(bubble);

    return row;
}


// ==========================================
// MARK RECEIVED MESSAGES AS READ
// ==========================================

async function markMessageAsRead(messageId) {

    if (readRequests.has(messageId)) {
        return;
    }

    readRequests.add(messageId);

    try {

        const messageRef = doc(
            db,
            "conversations",
            conversationId,
            "messages",
            messageId
        );

        await updateDoc(messageRef, {
            read: true
        });

    } catch (error) {

        console.error("Mark message as read error:", error);
    }
}


// ==========================================
// LISTEN TO MESSAGES
// ==========================================

function listenToMessages() {

    const messagesRef = collection(
        db,
        "conversations",
        conversationId,
        "messages"
    );

    const messagesQuery = query(
        messagesRef,
        orderBy("createdAt", "desc"),
        limit(100)
    );

    unsubscribeMessages = onSnapshot(
        messagesQuery,

        (snapshot) => {

            chatMessages.innerHTML = "";

            if (snapshot.empty) {

                const notice = document.createElement("div");

                notice.className = "notice";
                notice.textContent =
                    "هذه بداية محادثتكما. أرسل أول رسالة 💙";

                chatMessages.appendChild(notice);

            } else {

                const messages = [...snapshot.docs].reverse();

                messages.forEach((messageDoc) => {

                    const data = messageDoc.data();

                    chatMessages.appendChild(
                        renderMessage(data)
                    );

                    if (
                        data.senderId !== currentUser.uid &&
                        data.read === false
                    ) {

                        markMessageAsRead(messageDoc.id);
                    }

                });
            }

            scrollToBottom();
        },

        (error) => {

            console.error("Messages listener error:", error);

            showError(
                "تعذر تحميل الرسائل. تحقق من اتصال الإنترنت وصلاحيات المحادثة."
            );
        }
    );
}


// ==========================================
// SEND MESSAGE
// ==========================================

chatForm.addEventListener("submit", async (event) => {

    event.preventDefault();

    if (!currentUser || !conversationId || sendingMessage) {
        return;
    }

    const text = messageInput.value.trim();

    if (!text) {
        return;
    }

    if (text.length > 2000) {

        showError("الرسالة لا يمكن أن تتجاوز 2000 حرف.");

        return;
    }

    sendingMessage = true;

    sendButton.disabled = true;

    try {

        const conversationRef = doc(
            db,
            "conversations",
            conversationId
        );

        const messageRef = doc(
            collection(
                db,
                "conversations",
                conversationId,
                "messages"
            )
        );

        const batch = writeBatch(db);

        // Create message

        batch.set(messageRef, {

            senderId: currentUser.uid,

            text: text,

            createdAt: serverTimestamp(),

            read: false

        });

        // Update conversation last message

        batch.update(conversationRef, {

            lastMessage: text,

            lastMessageAt: serverTimestamp(),

            lastSenderId: currentUser.uid

        });

        await batch.commit();

        messageInput.value = "";

        chatError.style.display = "none";

        messageInput.focus();

    } catch (error) {

        console.error("Send message error:", error);

        showError(
            "تعذر إرسال الرسالة. تأكد من أنكما ما زلتما صديقين وحاول مجدداً."
        );

    } finally {

        sendingMessage = false;

        sendButton.disabled = false;
    }

});


// ==========================================
// INITIALIZE CHAT
// ==========================================

async function initializeChat() {

    try {

        if (!conversationId) {

            throw new Error("رابط المحادثة غير صحيح.");
        }

        const parts = conversationId.split("_");

        if (parts.length !== 2) {

            throw new Error("معرّف المحادثة غير صالح.");
        }

        const sortedParts = [...parts].sort();

        if (sortedParts.join("_") !== conversationId) {

            throw new Error("ترتيب معرّف المحادثة غير صحيح.");
        }

        if (!parts.includes(currentUser.uid)) {

            throw new Error("ليس لديك صلاحية الدخول إلى هذه المحادثة.");
        }

        friendUid = parts.find(
            uid => uid !== currentUser.uid
        );

        if (!friendUid) {

            throw new Error("تعذر تحديد الطرف الآخر في المحادثة.");
        }

        // Get conversation

        const conversationRef = doc(
            db,
            "conversations",
            conversationId
        );

        const conversationSnapshot = await getDoc(conversationRef);

        if (!conversationSnapshot.exists()) {

            throw new Error("هذه المحادثة غير موجودة.");
        }

        const conversation = conversationSnapshot.data();

        if (
            !Array.isArray(conversation.participants) ||
            !conversation.participants.includes(currentUser.uid) ||
            !conversation.participants.includes(friendUid)
        ) {

            throw new Error("ليس لديك صلاحية الوصول إلى هذه المحادثة.");
        }

        // Load friend

        await loadFriendInfo();

        // Listen to messages

        listenToMessages();

        sendButton.disabled = false;

        hideLoading();

    } catch (error) {

        console.error("Initialize chat error:", error);

        hideLoading();

        showError(
            error.message || "حدث خطأ أثناء فتح المحادثة."
        );
    }
}


// ==========================================
// AUTH STATE
// ==========================================

onAuthStateChanged(auth, async (user) => {

    if (!user) {

        window.location.href = "login.html";

        return;
    }

    currentUser = user;

    await initializeChat();
});


// ==========================================
// CLEANUP
// ==========================================

window.addEventListener("beforeunload", () => {

    if (unsubscribeMessages) {

        unsubscribeMessages();
    }
});
