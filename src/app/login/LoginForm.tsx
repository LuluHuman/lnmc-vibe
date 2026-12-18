"use client";

import { useActionState } from "react";
import { login, type LoginState } from "./actions";

export function LoginForm({ defaultServer }: { defaultServer: string }) {
    const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
    return (
        <form action={action} className="login-form">
            <label className="field">
                <span>Server</span>
                <input name="server" type="url" defaultValue={defaultServer} placeholder="https://music.example.com" required />
            </label>
            <label className="field">
                <span>Username</span>
                <input name="username" autoComplete="username" required />
            </label>
            <label className="field">
                <span>Password</span>
                <input name="password" type="password" autoComplete="current-password" required />
            </label>
            {state.error && <p className="login-error">{state.error}</p>}
            <button className="btn filled" disabled={pending}>
                {pending ? "Signing in…" : "Sign in"}
            </button>
        </form>
    );
}
