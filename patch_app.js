const fs = require('fs');
const path = require('path');

const file = 'c:/Users/hp/Desktop/react project/app/src/App.jsx';
let content = fs.readFileSync(file, 'utf8');

// 1. Add imports to the top
content = content.replace(
  'import { useState, useEffect, useCallback, useRef } from "react";',
  'import { useState, useEffect, useCallback, useRef } from "react";\nimport { Authenticator } from "@aws-amplify/ui-react";\nimport "@aws-amplify/ui-react/styles.css";\nimport { signOut } from "aws-amplify/auth";'
);

// 2. Replace AuthPage with RoleSetup
const authPageRegex = /\/\/ ───+[\s\n]+\/\/ AUTH PAGE[\s\n]+\/\/ ───+[\s\S]+?(?=\/\/ ───+[\s\n]+\/\/ FREELANCER PROFILE FORM)/;
const roleSetupCode = `// ─────────────────────────────────────────────────────────────────────────────
// ROLE SETUP (Post Cognito Sync)
// ─────────────────────────────────────────────────────────────────────────────
function RoleSetup({ cognitoUser, onSynced }) {
  const [role, setRole] = useState("freelancer");
  const [busy, setBusy] = useState(false);
  const name = cognitoUser?.signInDetails?.loginId || cognitoUser?.username || "Guest";

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const { ok } = await authAPI.sync(name.split('@')[0], role);
    setBusy(false);
    if (ok) onSynced();
  };

  return (
    <div className="auth-page">
      <div className="auth-right" style={{ flex: 1 }}>
        <div className="auth-form-wrap">
          <h2 className="auth-title">Welcome to WorkSphere!</h2>
          <p className="auth-subtitle">Just one more step: how do you want to use the platform?</p>
          <form onSubmit={submit} className="auth-form">
            <div className="field">
              <div className="role-picker">
                {[
                  { r: "freelancer", label: "Find Work",   desc: "Freelancer" },
                  { r: "client",     label: "Hire Talent", desc: "Client"     },
                ].map(({ r, label, desc }) => (
                  <button key={r} type="button"
                    className={\`role-btn \${role === r ? "role-btn--on" : ""}\`}
                    style={role === r ? { borderColor: RC[r], color: RC[r], background: RC[r] + "18" } : {}}
                    onClick={() => setRole(r)}
                  >
                    <span style={{ fontSize: "1.3rem" }}>{RI[r]}</span>
                    <span className="role-btn__label">{label}</span>
                    <span className="role-btn__desc">{desc}</span>
                  </button>
                ))}
              </div>
            </div>
            <button className="btn btn--primary btn--full" style={{ marginTop: 20 }} type="submit" disabled={busy}>
              {busy ? <Spinner size={16} /> : "Complete Setup →"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

`;
content = content.replace(authPageRegex, roleSetupCode);

// 3. Replace ROOT APP
const rootAppRegex = /\/\/ ───+[\s\n]+\/\/ ROOT APP[\s\n]+\/\/ ───+[\s\S]+$/;
const rootCode = `// ─────────────────────────────────────────────────────────────────────────────
// ROOT APP
// ─────────────────────────────────────────────────────────────────────────────
export default function App() {
  const [user,    setUser]    = useState(null);
  const [page,    setPage]    = useState("home");
  const [booting, setBooting] = useState(true);
  const [needsSync, setNeedsSync] = useState(false);
  const { push, ToastContainer } = useToast();

  const fetchLocalUser = useCallback(async () => {
    const { ok, data } = await authAPI.me();
    if (ok && data.user) {
      const u = data.user;
      setUser(u);
      setNeedsSync(false);
      if (u.role === ROLE.admin) setPage("home");
      else {
        const hasProfile = u.profile && Object.values(u.profile).some((v) => v && v !== u.id);
        setPage(hasProfile ? "home" : "profile");
      }
    } else {
      setNeedsSync(true);
    }
    setBooting(false);
  }, []);

  const handleLogout = async () => {
    try { await signOut(); } catch (e) {}
    clearToken();
    setUser(null);
    setNeedsSync(false);
    setPage("home");
    push("Logged out successfully.", "success");
  };

  return (
    <div className="app">
      <ToastContainer />
      {!user && !needsSync ? (
        <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background:"#07080d" }}>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize:"2rem", color:"#00d4aa", marginBottom:16 }}>◈ WorkSphere</div>
            <Authenticator>
              {({ signOut: amplifySignOut, user: cognitoUser }) => {
                // If we get here, Authenticator successfully signed in
                if (cognitoUser && booting) {
                  fetchLocalUser();
                }
                return (
                  <div style={{ textAlign: "center", padding: 40 }}>
                    <Spinner size={32} />
                    <p style={{ marginTop: 20 }}>Syncing your session...</p>
                  </div>
                );
              }}
            </Authenticator>
          </div>
        </div>
      ) : needsSync ? (
        // Passing cognitoUser logic cleanly to RoleSetup
        <Authenticator>
          {({ user: cognitoUser }) => (
            <RoleSetup cognitoUser={cognitoUser || {}} onSynced={() => { setBooting(true); fetchLocalUser(); }} />
          )}
        </Authenticator>
      ) : (
        <>
          <Navbar user={user} page={page} setPage={setPage} onLogout={handleLogout} />

          <main className="main">
            {page === "home"         && <HomePage      user={user} push={push} />}
            {page === "profile"      && user.role === ROLE.freelancer && <FreelancerProfilePage user={user} setUser={setUser} push={push} />}
            {page === "profile"      && user.role === ROLE.client     && <ClientProfilePage     user={user} setUser={setUser} push={push} />}
            {page === "applications" && user.role === ROLE.freelancer && <MyApplicationsPage />}
            {page === "admin"        && user.role === ROLE.admin      && <AdminPanel push={push} />}
          </main>

          <footer className="footer">
            ◈ WorkSphere · React + Node.js + PostgreSQL · AWS-ready
          </footer>
        </>
      )}
    </div>
  );
}
`;
content = content.replace(rootAppRegex, rootCode);

fs.writeFileSync(file, content);
console.log("Successfully updated App.jsx");
