// ==========================================
// TAWASOL | Notifications
// Version 1.1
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
    updateDoc,
    addDoc,
    serverTimestamp,
    getDocs,
    writeBatch
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// ELEMENTS
const notificationsList =
    document.getElementById("notificationsList");

const notificationsCount =
    document.getElementById("notificationsCount");

const markAllReadBtn =
    document.getElementById("markAllReadBtn");

// STATE
let currentUser = null;
let unsubscribeNotifications = null;

// ALLOWED TYPES
const NOTIFICATION_TYPES = new Set([
    "friend_request",
    "friend_accepted",
    "message",
    "like",
    "comment"
]);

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
    if (!notificationsList) return;
    notificationsList.replaceChildren();

    const box = document.createElement("div");
    box.className = "notification-empty";
    box.textContent = "لا توجد إشعارات حتى الآن 🔔";

    notificationsList.appendChild(box);
}

// ERROR
function showError(message) {
    if (!notificationsList) return;
    notificationsList.replaceChildren();

    const box = document.createElement("div");
    box.className = "notification-empty notification-error";
    box.textContent = message;

    notificationsList.appendChild(box);
}

// SHARED: CREATE NOTIFICATION
export async function createNotification({
    recipientId,
    senderId,
    senderName = "",
    type,
    text = "",
    link = "",
    entityId = ""
}) {
    if (!recipientId || !senderId || recipientId === senderId) {
        return null;
    }

    if (!NOTIFICATION_TYPES.has(type)) {
        throw new Error("Unsupported notification type: " + type);
    }

    const payload = {
        recipientId,
        senderId,
        senderName: String(senderName || "").trim().slice(0, 100),
        type,
        text: String(text || "").trim().slice(0, 300),
        link: String(link || "").trim().slice(0, 300),
        entityId: String(entityId || "").trim().slice(0, 150),
        read: false,
        createdAt: serverTimestamp()
    };

    const ref = await addDoc(collection(db, "notifications"), payload);
    return ref.id;
}

// SHARED: MARK ONE AS READ
export async function markNotificationAsRead(notificationId) {
    if (!notificationId) return;

    await updateDoc(
        doc(db, "notifications", notificationId),
        { read: true }
    );
}

// SHARED: MARK ALL AS READ FOR USER
export async function markAllNotificationsAsRead(userId) {
    if (!userId) return 0;

    const unreadQuery = query(
        collection(db, "notifications"),
        where("recipientId", "==", userId),
        where("read", "==", false),
        limit(200)
    );

    const snapshot = await getDocs(unreadQuery);
    if (snapshot.empty) return 0;

    const batch = writeBatch(db);
    snapshot.docs.forEach((item) => {
        batch.update(item.ref, { read: true });
    });

    await batch.commit();
    return snapshot.size;
}

// SHARED: UNREAD COUNT SUBSCRIPTION (FOR HEADER BADGE)
export function subscribeUnreadNotificationsCount(userId, onCountChange) {
    if (!userId || typeof onCountChange !== "function") {
        return () => {};
    }

    const unreadQuery = query(
        collection(db, "notifications"),
        where("recipientId", "==", userId),
        where("read", "==", false),
        limit(100)
    );

    return onSnapshot(
        unreadQuery,
        (snapshot) => {
            onCountChange(snapshot.size);
        },
        (error) => {
            console.error("Unread Notifications Badge Error:", error);
            onCountChange(0);
        }
    );
}

// CREATE NOTIFICATION CARD
function createNotificationCard(id, data) {
    const item = document.createElement("article");

    item.className = "notification-item";
    item.dataset.id = id;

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

        link.addEventListener("click", async (event) => {
            if (!data.read) {
                event.preventDefault();
                try {
                    await markNotificationAsRead(id);
                } catch (error) {
                    console.error("Mark Read Error:", error);
                } finally {
                    window.location.href = data.link;
                }
            }
        });

        content.appendChild(link);
    } else {
        item.style.cursor = "pointer";
        item.addEventListener("click", async () => {
            if (!data.read) {
                try {
                    await markNotificationAsRead(id);
                } catch (error) {
                    console.error("Mark Read Error:", error);
                }
            }
        });
    }

    item.append(icon, content);

    return item;
}

// LISTEN TO NOTIFICATIONS
function listenToNotifications() {
    if (!notificationsList || !notificationsCount) return;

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

                if (markAllReadBtn) {
                    markAllReadBtn.disabled = true;
                }

                return;
            }

            const unreadCount = snapshot.docs.filter(
                item => item.data().read === false
            ).length;

            notificationsCount.textContent =
                "لديك " + snapshot.size +
                " إشعار، منها " + unreadCount +
                " غير مقروء";

            if (markAllReadBtn) {
                markAllReadBtn.disabled = unreadCount === 0;
            }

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

// MARK ALL BUTTON
if (markAllReadBtn) {
    markAllReadBtn.addEventListener("click", async () => {
        if (!currentUser) return;

        markAllReadBtn.disabled = true;
        try {
            await markAllNotificationsAsRead(currentUser.uid);
        } catch (error) {
            console.error("Mark All Read Error:", error);
            markAllReadBtn.disabled = false;
        }
    });
}

// AUTHENTICATION
onAuthStateChanged(auth, (user) => {
    currentUser = user;

    if (!user) {
        if (unsubscribeNotifications) {
            unsubscribeNotifications();
            unsubscribeNotifications = null;
        }

        if (notificationsList) {
            window.location.href = "login.html";
        }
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
