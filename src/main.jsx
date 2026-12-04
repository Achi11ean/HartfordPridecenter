import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.jsx";
import { AuthProvider } from "./AuthContext";
import { EventProvider } from "./EventContext.jsx";
import { ArtistProvider } from "./ArtistContext.jsx";
import { AdminProvider } from "./AdminContext.jsx";
import { PatronProvider } from "./PatronContext.jsx";
import { OrganizerAdminProvider } from "./OrganizerAdminContext.jsx";
import { PrideAuthProvider } from "./PrideAuthContext.jsx";

createRoot(document.getElementById("root")).render(
 <StrictMode>
    <AdminProvider>
      <AuthProvider>
        <PatronProvider>
          <ArtistProvider>
            <EventProvider>
              <OrganizerAdminProvider>
                <PrideAuthProvider>
                    <App />
                </PrideAuthProvider>
              </OrganizerAdminProvider>
            </EventProvider>
          </ArtistProvider>
        </PatronProvider>
      </AuthProvider>
    </AdminProvider>
  </StrictMode>
);

