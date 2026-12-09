/**
 * Features that cost money or need an outside account, switched on at
 * build time (Vercel, Settings, Environment Variables). Off by default.
 *
 *   VITE_SMS_ENABLED=true  shows the Text (SMS) switches in Settings. Turn it on
 *                          only after SMS sending is set up on the server
 *                          (docs/notifications.md), or texts will not arrive.
 */
export const SMS_ON = import.meta.env.VITE_SMS_ENABLED === "true";
