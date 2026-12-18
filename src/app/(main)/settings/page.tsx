import { SettingsForm } from "./SettingsForm";

export const metadata = { title: "Settings" };

export default function SettingsPage() {
    return (
        <div className="page">
            <h1 className="page-title">Settings</h1>
            <SettingsForm />
        </div>
    );
}
