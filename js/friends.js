// ==========================================
// TAWASOL | Friends Page
// Version 1.3
// Friends + Private Messaging + Notifications Helpers
// ==========================================

import { auth, db } from "./firebase.js";
import { createNotification } from "./notifications.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import {
    collection,
    query,
    where,
    onSnapshot,
    doc,
    getDoc,
    getDocs,
    setDoc,
    updateDoc,
    deleteDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// ELEMENTS
const friendsList = document.getElementById("friendsList");
const friendsCount = document.getElementById("friendsCount");

// STATE
let currentUser = null;
let sentFriends = [];
let receivedFriends = [];
let sentLoaded = false;
let receivedLoaded = false;
let unsubscribeSent = null;
let unsubscribeReceived = null;
let renderNumber = 0;

// SIMPLE SESSION USER CACHE (saves Spark reads)
const userCache = new Map();

// HELPERS
function showMessage(message, isError = false) {
    if (!friendsList) return;
    friendsList.replaceChildren();

    const box = document.createElement("div");
    box.className = isError
        ? "friends-message error"
        : "friends-message";

    box.textContent = message;
    friendsList.appendChild(box);
}

function getInitial(name) {
    return (name || "ت").trim().charAt(0).toUpperCase();
}

function stopListeners() {
    if (unsubscribeSent) {
        unsubscribeSent();
        unsubscribeSent = null;
    }

    if (unsubscribeReceived) {
        unsubscribeReceived();
        unsubscribeReceived = null;
    }
}

async function getUserProfileCached(uid) {
    if (userCache.has(uid)) {
        return userCache.get(uid);
    }

    const snap = await getDoc(doc(db, "users", uid));
    const data = snap.exists() ? snap.data() : null;
    userCache.set(uid, data);
    return data;
}

// ==========================================
// FRIEND REQUESTS + NOTIFICATIONS HELPERS
// ==========================================

export async function sendFriendRequestWithNotification({
    senderId,
    senderName = "مستخدم تواصل",
    receiverId,
    requestId = null
}) {
    if (!senderId || !receiverId || senderId === receiverId) {
        throw new Error("Invalid friend request participants.");
    }

    const docId = requestId || `${senderId}_${receiverId}`;
    const requestRef = doc(db, "friendRequests", docId);

    await setDoc(
        requestRef,
        {
            senderId,
            receiverId,
            status: "pending",
            createdAt: serverTimestamp()
        },
        { merge: true }
    );

    try {
        await createNotification({
            recipientId: receiverId,
            senderId,
            senderName,
            type: "friend_request",
            text: `${senderName} أرسل لك طلب صداقة`,
            link: "friends.html",
            entityId: docId
        });
    } catch (notifError) {
        console.warn("Friend request notification failed:", notifError);
    }

    return docId;
}

export async function acceptFriendRequestWithNotification({
    requestId,
    currentUserId,
    currentUserName = "مستخدم تواصل",
    otherUserId
}) {
    if (!requestId || !currentUserId || !otherUserId) {
        throw new Error("Missing parameters for accepting friend request.");
    }

    const requestRef = doc(db, "friendRequests", requestId);

    await updateDoc(requestRef, {
        status: "accepted",
        acceptedAt: serverTimestamp()
    });

    try {
        await createNotification({
            recipientId: otherUserId,
            senderId: currentUserId,
            senderName: currentUserName,
            type: "friend_accepted",
            text: `${currentUserName} قبل طلب صداقتك`,
            link: `user-profile.html?uid=${encodeURIComponent(currentUserId)}`,
            entityId: requestId
        });
    } catch (notifError) {
        console.warn("Friend accepted notification failed:", notifError);
    }
}

// ==========================================
// FIND OR CREATE PRIVATE CONVERSATION
// ==========================================

async function findConversation(friendUid) {
    const conversationsQuery = query(
        collection(db, "conversations"),
        where(
            "participants",
            "array-contains",
            currentUser.uid
        )
    );

    const snapshot = await getDocs(conversationsQuery);

    const existingConversation = snapshot.docs.find((item) => {
        const participants = item.data().participants || [];
        return participants.includes(friendUid);
    });

    return existingConversation
        ? existingConversation.id
        : null;
}

async function openConversation(friendUid, button) {
    if (!currentUser || button.disabled) {
        return;
    }

    button.disabled = true;
    button.textContent = "جارٍ فتح المحادثة...";

    try {
        let conversationId = await findConversation(friendUid);

        if (!conversationId) {
            const participants = [
                currentUser.uid,
                friendUid
            ].sort();

            conversationId =
                participants[0] + "_" + participants[1];

            const conversationRef = doc(
                db,
                "conversations",
                conversationId
            );

            try {
                await setDoc(conversationRef, {
                    participants: participants,
                    createdAt: serverTimestamp(),
                    lastMessage: "",
                    lastMessageAt: serverTimestamp(),
                    lastSenderId: ""
                });
            } catch (createError) {
                console.warn(
                    "Conversation creation attempt:",
                    createError
                );

                const existingId = await findConversation(friendUid);
                if (!existingId) {
                    throw createError;
                }
                conversationId = existingId;
            }
        }

        window.location.href =
            "chat.html?id=" + encodeURIComponent(conversationId);
    } catch (error) {
        console.error("Open Conversation Error:", error);

        alert(
            error.code === "permission-denied"
                ? "تعذر فتح المحادثة. تأكد من أن الصداقة ما زالت قائمة."
                : "حدث خطأ أثناء فتح المحادثة. حاول مرة أخرى."
        );

        button.disabled = false;
        button.textContent = "💬 إرسال رسالة";
    }
}

// ==========================================
// FRIEND CARD
// ==========================================

function createFriendCard(uid, data, requestRef) {
    const card = document.createElement("article");
    card.className = "friend-card";

    const avatar = document.createElement("div");
    avatar.className = "friend-avatar";

    if (data.photoURL) {
        const image = document.createElement("img");
        image.src = data.photoURL;
        image.alt = data.name || "صورة الصديق";

        image.onerror = () => {
            avatar.replaceChildren();
            avatar.textContent = getInitial(data.name);
        };

        avatar.appendChild(image);
    } else {
        avatar.textContent = getInitial(data.name);
    }

    const info = document.createElement("div");
    info.className = "friend-info";

    const name = document.createElement("strong");
    name.textContent = data.name || "مستخدم تواصل";

    const username = document.createElement("span");
    username.textContent = data.username
        ? "@" + data.username
        : "عضو في تواصل";

    const actions = document.createElement("div");
    actions.className = "friend-actions";

    const profileLink = document.createElement("a");
    profileLink.className = "friend-profile-link";
    profileLink.href =
        "user-profile.html?uid=" + encodeURIComponent(uid);
    profileLink.textContent = "عرض الملف الشخصي";

    const messageButton = document.createElement("button");
    messageButton.type = "button";
    messageButton.className = "friend-message";
    messageButton.textContent = "💬 إرسال رسالة";

    messageButton.addEventListener("click", () => {
        openConversation(uid, messageButton);
    });

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "friend-remove";
    removeButton.textContent = "إزالة الصداقة";

    removeButton.addEventListener("click", async () => {
        if (!confirm("هل تريد إزالة هذا الصديق؟")) {
            return;
        }

        removeButton.disabled = true;
        removeButton.textContent = "جارٍ الإزالة...";

        try {
            await deleteDoc(requestRef);
            userCache.delete(uid);
        } catch (error) {
            console.error("Remove Friend Error:", error);

            alert(
                error.code === "permission-denied"
                    ? "ليس لديك صلاحية إزالة هذه الصداقة."
                    : "تعذرت إزالة الصداقة. حاول مرة أخرى."
            );

            removeButton.disabled = false;
            removeButton.textContent = "إزالة الصداقة";
        }
    });

    actions.append(
        profileLink,
        messageButton,
        removeButton
    );

    info.append(name, username, actions);
    card.append(avatar, info);

    return card;
}

// ==========================================
// RENDER FRIENDS
// ==========================================

async function renderFriends() {
    if (!friendsList || !friendsCount) return;
    if (!sentLoaded || !receivedLoaded) return;

    const thisRender = ++renderNumber;
    const friendsMap = new Map();

    sentFriends.forEach((item) => {
        friendsMap.set(item.data.receiverId, {
            uid: item.data.receiverId,
            requestRef: item.ref
        });
    });

    receivedFriends.forEach((item) => {
        friendsMap.set(item.data.senderId, {
            uid: item.data.senderId,
            requestRef: item.ref
        });
    });

    const friends = Array.from(friendsMap.values());

    friendsCount.textContent =
        "👥 عدد الأصدقاء: " + friends.length;

    if (friends.length === 0) {
        showMessage(
            "ليس لديك أصدقاء حتى الآن.\nابحث عن أشخاص جدد وابدأ تكوين صداقاتك! 💙"
        );
        return;
    }

    showMessage("جارٍ تحميل بيانات الأصدقاء...");

    try {
        const friendCards = await Promise.all(
            friends.map(async (friend) => {
                const userData = await getUserProfileCached(friend.uid);

                if (!userData || userData.status !== "active") {
                    return null;
                }

                return createFriendCard(
                    friend.uid,
                    userData,
                    friend.requestRef
                );
            })
        );

        if (thisRender !== renderNumber) return;

        friendsList.replaceChildren();

        const validCards = friendCards.filter(Boolean);

        if (validCards.length === 0) {
            showMessage("لا توجد حسابات أصدقاء متاحة حالياً.");
            friendsCount.textContent = "👥 عدد الأصدقاء: 0";
            return;
        }

        validCards.forEach((card) => {
            friendsList.appendChild(card);
        });

        friendsCount.textContent =
            "👥 عدد الأصدقاء: " + validCards.length;
    } catch (error) {
        console.error("Render Friends Error:", error);

        if (thisRender !== renderNumber) return;

        showMessage(
            error.code === "permission-denied"
                ? "تعذر الوصول إلى بيانات الأصدقاء. تحقق من صلاحيات Firestore."
                : "حدث خطأ أثناء تحميل الأصدقاء.",
            true
        );
    }
}

// ==========================================
// LISTEN TO FRIENDSHIPS
// ==========================================

function listenToFriends() {
    if (!friendsList || !friendsCount) return;

    stopListeners();

    sentLoaded = false;
    receivedLoaded = false;
    sentFriends = [];
    receivedFriends = [];

    friendsCount.textContent = "👥 عدد الأصدقاء: ...";
    showMessage("جارٍ تحميل قائمة الأصدقاء...");

    const requestsRef = collection(db, "friendRequests");

    const sentQuery = query(
        requestsRef,
        where("senderId", "==", currentUser.uid),
        where("status", "==", "accepted")
    );

    const receivedQuery = query(
        requestsRef,
        where("receiverId", "==", currentUser.uid),
        where("status", "==", "accepted")
    );

    unsubscribeSent = onSnapshot(
        sentQuery,
        (snapshot) => {
            sentFriends = snapshot.docs.map((item) => ({
                ref: item.ref,
                data: item.data()
            }));

            sentLoaded = true;
            renderFriends();
        },
        (error) => {
            console.error("Sent Friends Listener Error:", error);
            showMessage(
                "تعذر تحميل الأصدقاء. تحقق من صلاحيات Firestore.",
                true
            );
        }
    );

    unsubscribeReceived = onSnapshot(
        receivedQuery,
        (snapshot) => {
            receivedFriends = snapshot.docs.map((item) => ({
                ref: item.ref,
                data: item.data()
            }));

            receivedLoaded = true;
            renderFriends();
        },
        (error) => {
            console.error("Received Friends Listener Error:", error);
            showMessage(
                "تعذر تحميل الأصدقاء. تحقق من صلاحيات Firestore.",
                true
            );
        }
    );
}

// ==========================================
// AUTHENTICATION
// ==========================================

onAuthStateChanged(auth, (user) => {
    currentUser = user;

    if (!user) {
        stopListeners();
        if (friendsList) {
            window.location.href = "login.html";
        }
        return;
    }

    listenToFriends();
});

window.addEventListener("pagehide", stopListeners);
 
