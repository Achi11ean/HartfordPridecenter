import React from "react";
import { usePrideAuth } from "./PrideAuthContext";
import ManagePridePod from "./ManagePridePod";
import { PodError, PodLoading } from "./PodShared";

// Optional adapter for Encorbit dashboards that use PrideAuthContext.
// Hartford's AuthContext dashboard imports ManagePridePod directly.
export default function PridePodManager(props) {
  const { token, loaded, isAdmin, isAuthenticated, prideId } = usePrideAuth();
  if (!loaded) return <div className="ep"><PodLoading compact /></div>;
  if (!isAuthenticated || !token) return <div className="ep ep-manager"><PodError message="Please sign in to your Pride administrator account." /></div>;
  if (!isAdmin) return <div className="ep ep-manager"><PodError message="Only Pride admins can manage podcasts. Staff accounts do not have access." /></div>;
  return <ManagePridePod {...props} token={token} authToken={token} prideId={prideId} />;
}
