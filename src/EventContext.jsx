import React, { createContext, useContext, useState, useEffect } from "react";
import axios from "axios";

export const EventContext = createContext();

export const EventProvider = ({ children }) => {
  const [eventToken, setEventToken] = useState(null);
  const [eventHostId, setEventHostId] = useState(null);
  const [eventSlug, setEventSlug] = useState(null);
  const [loaded, setLoaded] = useState(false);

  // ✅ HYDRATE EVENT SESSION ON LOAD
  useEffect(() => {
    const token = sessionStorage.getItem("event_token");
    const hostId = sessionStorage.getItem("event_host_id");
    const slug = sessionStorage.getItem("event_slug");

    if (token) {
      setEventToken(token);
      setEventHostId(hostId ? Number(hostId) : null);
      setEventSlug(slug);
      axios.defaults.headers.common["Authorization"] = `Bearer ${token}`;
    }

    setLoaded(true);
  }, []);

  // ✅ EVENT ADMIN LOGIN
  const eventLogin = (token, event_host_id, slug) => {
    sessionStorage.setItem("event_token", token);
    sessionStorage.setItem("event_host_id", Number(event_host_id));
    sessionStorage.setItem("event_slug", slug);

    setEventToken(token);
    setEventHostId(Number(event_host_id));
    setEventSlug(slug);

    axios.defaults.headers.common["Authorization"] = `Bearer ${token}`;
  };

  // ✅ EVENT ADMIN LOGOUT
  const eventLogout = () => {
    sessionStorage.removeItem("event_token");
    sessionStorage.removeItem("event_host_id");
    sessionStorage.removeItem("event_slug");

    setEventToken(null);
    setEventHostId(null);
    setEventSlug(null);

    delete axios.defaults.headers.common["Authorization"];
    window.location.href = "/";
  };

  const value = {
    eventToken,
    eventHostId,
    eventSlug,
    eventLogin,
    eventLogout,
    isEventAdmin: !!eventToken,
    loaded,
  };

  if (!loaded) return null;

  return (
    <EventContext.Provider value={value}>
      {children}
    </EventContext.Provider>
  );
};

export const useEventAuth = () => useContext(EventContext);
