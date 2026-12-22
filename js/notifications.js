// ==========================================
// TAWASOL | Notifications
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
    orderBy,
    limit,
    onSnapshot,
    doc,
    updateDoc
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// ELEMENTS
const notificationsList =
    document.getElementById("notificationsList");

const notificationsCount =
    document.getElementById("notificationsCount");

// STATE
let currentUser = null;
let unsubscribeNotifications = null;

// ICONS
function getNotificationIcon(type) {
    const icons = {
        friend_request: "👤",
        friend_accepted: "🤝",
        message: "💬",
        like: "❤️",
        comment: "💭"
    };

    return icons[type] || "🔔";
}

// TIME
function formatTime(timestamp) {
    if (!timestamp || typeof timestamp.toDate !== "function") {
        return "حديثاً";
    }

    return timestamp.toDate().toLocaleString("ar-EG", {
        dateStyle: "short",
        timeStyle: "short"
    });
}

// EMPTY MESSAGE
function showEmpty() {
    notificationsList.replaceChildren();

    const box = document.createElement("div");
    box.className = "notification-empty";
    box.textContent = "لا توجد إشعارات حتى الآن 🔔";

    notificationsList.appendChild(box);
}

// ERROR
function showError(message) {
    notificationsList.replaceChildren();

    const box = document.createElement("div");
    box.className = "notification-empty notification-error";
    box.textContent = message;

    notificationsList.appendChild(box);
}

// CREATE NOTIFICATION CARD
function createNotificationCard(id, data) {
    const item = document.createElement("article");

    item.className = "notification-item";

    if (!data.read) {
        item.classList.add("unread");
    }

    const icon = document.createElement("div");
    icon.className = "notification-icon";
    icon.textContent = getNotificationIcon(data.type);

    const content = document.createElement("div");
    content.className = "notification-content";

    const message = document.createElement("div");
    message.className = "notification-text";
    message.textContent = data.text || "لديك إشعار جديد";

    const time = document.createElement("span");
    time.className = "notification-time";
    time.textContent = formatTime(data.createdAt);

    content.append(message, time);

    if (data.link) {
        const link = document.createElement("a");

        link.className = "notification-action";
        link.href = data.link;
        link.textContent = "عرض";

        link.addEventListener("click", async () => {
            if (!data.read) {
                try {
                    await updateDoc(
                        doc(db, "notifications", id),
                        { read: true }
                    );
                } catch (error) {
                    console.error("Mark Read Error:", error);
                }
            }
        });

        content.appendChild(link);
    }

    item.append(icon, content);

    return item;
}

// LISTEN TO NOTIFICATIONS
function listenToNotifications() {
    if (unsubscribeNotifications) {
        unsubscribeNotifications();
    }

    notificationsList.textContent =
        "جارٍ تحميل الإشعارات...";

    notificationsCount.textContent =
        "جارٍ تحميل الإشعارات...";

    const notificationsQuery = query(
        collection(db, "notifications"),
        where("recipientId", "==", currentUser.uid),
        orderBy("createdAt", "desc"),
        limit(100)
    );

    unsubscribeNotifications = onSnapshot(
        notificationsQuery,

        (snapshot) => {
            if (snapshot.empty) {
                showEmpty();

                notificationsCount.textContent =
                    "لا توجد إشعارات";

                return;
            }

            const unreadCount = snapshot.docs.filter(
                item => item.data().read === false
            ).length;

            notificationsCount.textContent =
                "لديك " + snapshot.size +
                " إشعار، منها " + unreadCount +
                " غير مقروء";

            notificationsList.replaceChildren();

            snapshot.docs.forEach((item) => {
                const card = createNotificationCard(
                    item.id,
                    item.data()
                );

                notificationsList.appendChild(card);
            });
        },

        (error) => {
            console.error(
                "Notifications Listener Error:",
                error
            );

            showError(
                error.code === "permission-denied"
                    ? "لا توجد صلاحية لقراءة الإشعارات. نحتاج إلى تحديث قواعد Firestore."
                    : "تعذر تحميل الإشعارات."
            );

            notificationsCount.textContent =
                "تعذر تحميل الإشعارات";
        }
    );
}

// AUTHENTICATION
onAuthStateChanged(auth, (user) => {
    currentUser = user;

    if (!user) {
        if (unsubscribeNotifications) {
            unsubscribeNotifications();
            unsubscribeNotifications = null;
        }

        window.location.href = "login.html";
        return;
    }

    listenToNotifications();
});

// CLEANUP
window.addEventListener("pagehide", () => {
    if (unsubscribeNotifications) {
        unsubscribeNotifications();
        unsubscribeNotifications = null;
    }
});
