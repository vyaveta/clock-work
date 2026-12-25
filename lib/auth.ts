import prisma from "@/lib/db";
import { assertNotBanned, assertSignupAllowed, clearInvites, promoteFirstAccount } from "@/lib/account-policy";
import { PRO_PRODUCT_ID, PRO_SLUG } from "@/features/billing/plan";
import { forgetSessions } from "@/features/notifications/server/devices";
import { checkout, polar, portal } from "@polar-sh/better-auth";
import { createPolarCore } from "@polar-sh/sdk/2026-10";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";

export const auth = betterAuth({
    database: prismaAdapter(prisma, {
        provider: "postgresql"
    }),
    emailAndPassword: {
        enabled: true,
        autoSignIn: true,
    },
    // These run for every sign-up and sign-in method, email and Google alike.
    databaseHooks: {
        user: {
            create: {
                before: async () => {
                    await assertSignupAllowed();
                },
                after: async (user) => {
                    await promoteFirstAccount(user.id).catch((error) => console.error("Could not make the first account an admin", error));
                },
            },
        },
        session: {
            create: {
                before: async (session) => {
                    await assertNotBanned(session.userId);
                },
            },
            delete: {
                // A device that is signed out, also by a new password, gets no push messages either. One whose sign-in
                // only ran out keeps them, and so does the one the password is changed on: it is signed in again at once.
                before: async (session, context) => {
                    const isHere = context?.path === "/change-password" && context.context.session?.session.id === session.id;
                    if (isHere || session.expiresAt < new Date()) return;
                    await forgetSessions(session.userId, { id: session.id }).catch((error) => console.error("Could not forget the push address of a signed-out device", error));
                },
            },
        },
        account: {
            create: {
                // An invited user who set a password, or signed in with Google, no longer needs the link.
                after: async (account) => {
                    await clearInvites(account.userId).catch((error) => console.error("Could not clear invite links", error));
                },
            },
        },
    },
    account: {
        accountLinking: {
            enabled: true,
            // A user may sign in to Clock Work with one address and send mail
            // from a different Google address they explicitly connect in the Gmail node.
            allowDifferentEmails: true,
            // Email/password accounts are not locally verified in this app.
            // Require Google's verified-email claim but allow it to verify the local account.
            requireLocalEmailVerified: false,
        },
    },
    plugins: [
        polar({
            client: createPolarCore({
                accessToken: process.env.POLAR_ACCESS_TOKEN!,
                environment: process.env.NODE_ENV === "production" ? "production" : "sandbox",
            }),
            createCustomerOnSignUp: true,
            use: [
                checkout({
                    products: [{ productId: PRO_PRODUCT_ID, slug: PRO_SLUG }],
                    // Back to the billing page, which asks Polar about the payment at once instead of waiting for
                    // its webhook. Polar fills in {CHECKOUT_ID}; the path is resolved against this site's own address.
                    successUrl: "/billing?checkout_id={CHECKOUT_ID}",
                    authenticatedUsersOnly: true,
                }),
                portal(),
            ],
        }),
    ],
    socialProviders: {
        google: {
            clientId: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
            // Keep normal Google sign-in limited to identity scopes. Gmail permission
            // is requested only by the Gmail node's authenticated linkSocial flow.
            scope: ["openid", "email", "profile"],
            accessType: "offline",
            // Google can otherwise return prompt=none after the user has granted
            // gmail.send once, which may omit the refresh token required by workflows.
            prompt: "consent",
        },
    },

})

