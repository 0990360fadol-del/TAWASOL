// ==========================================
// TAWASOL | Friends Page
// Version 1.0
// ==========================================

import { auth, db } from "./firebase.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import {
    collection,
    query,
    where,
    onSnapshot,
    doc,
    getDoc,
    deleteDoc
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// ==========================================
// ELEMENTS
// ==========================================

const friendsList = document.getElementById("friendsList");
const friendsCount = document.getElementById("friendsCount");

// ==========================================
// STATE
// ==========================================

let currentUser = null;

let sentFriends = [];
let receivedFriends = [];

let sentLoaded = false;
let receivedLoaded = false;

let unsubscribeSent = null;
let unsubscribeReceived = null;

let renderNumber = 0;

// ==========================================
// HELPERS
// ==========================================

function showMessage(message, isError = false) {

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

    actions.appendChild(removeButton);

    info.append(name, username, actions);

    card.append(avatar, info);

    return card;
}

// ==========================================
// LOAD FRIENDS
// ==========================================

async function renderFriends() {

    if (!sentLoaded || !receivedLoaded) {
        return;
    }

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

                const userSnapshot = await getDoc(
                    doc(db, "users", friend.uid)
                );

                if (!userSnapshot.exists()) {
                    return null;
                }

                const userData = userSnapshot.data();

                if (userData.status !== "active") {
                    return null;
                }

                return createFriendCard(
                    friend.uid,
                    userData,
                    friend.requestRef
                );
            })
        );

        if (thisRender !== renderNumber) {
            return;
        }

        friendsList.replaceChildren();

        const validCards = friendCards.filter(Boolean);

        if (validCards.length === 0) {

            showMessage("لا توجد حسابات أصدقاء متاحة حالياً.");

            return;
        }

        validCards.forEach((card) => {
            friendsList.appendChild(card);
        });

        friendsCount.textContent =
            "👥 عدد الأصدقاء: " + validCards.length;

    } catch (error) {

        console.error("Render Friends Error:", error);

        if (thisRender !== renderNumber) {
            return;
        }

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

    stopListeners();

    sentLoaded = false;
    receivedLoaded = false;

    sentFriends = [];
    receivedFriends = [];

    friendsCount.textContent = "👥 عدد الأصدقاء: ...";

    showMessage("جارٍ تحميل قائمة الأصدقاء...");

    const requestsRef = collection(db, "friendRequests");

    // الطلبات التي أرسلها المستخدم وتم قبولها
    const sentQuery = query(
        requestsRef,
        where("senderId", "==", currentUser.uid),
        where("status", "==", "accepted")
    );

    // الطلبات التي استقبلها المستخدم وتم قبولها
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
                "تعذر تحميل قائمة الأصدقاء. تحقق من صلاحيات Firestore.",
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
                "تعذر تحميل قائمة الأصدقاء. تحقق من صلاحيات Firestore.",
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

        window.location.href = "login.html";

        return;
    }

    listenToFriends();
});

// ==========================================
// CLEANUP
// ==========================================

window.addEventListener("pagehide", stopListeners);
