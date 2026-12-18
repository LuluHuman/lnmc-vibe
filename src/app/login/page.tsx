import Image from "next/image";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in · Navidrome" };

export default function LoginPage() {
    return (
        <main className="login-page">
            <div className="login-card">
                <Image src="/navidrome-logo.png" alt="" width={72} height={72} priority />
                <h1>Sign in to Navidrome</h1>
                <LoginForm defaultServer={process.env.NAVIDROME_URL ?? ""} />
            </div>
        </main>
    );
}
