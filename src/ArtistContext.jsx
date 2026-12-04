import React, { createContext, useContext, useState, useEffect } from "react";
import axios from "axios";

export const ArtistContext = createContext();

export const ArtistProvider = ({ children }) => {
  const [artistToken, setArtistToken] = useState(null);
  const [artistId, setArtistId] = useState(null);
  const [artistSlug, setArtistSlug] = useState(null);
  const [loaded, setLoaded] = useState(false);

  // ✅ HYDRATE SESSION ON LOAD
  useEffect(() => {

    const token = sessionStorage.getItem("artist_token");
    const id = sessionStorage.getItem("artist_id");
    const slug = sessionStorage.getItem("artist_slug");

    if (token) {
      setArtistToken(token);
      setArtistId(id);
      setArtistSlug(slug);
      axios.defaults.headers.common["Authorization"] = `Bearer ${token}`;
    }

    setLoaded(true);
  }, []);

  // ✅ LOGIN
  const artistLogin = (token, artist_id, slug) => {
    sessionStorage.setItem("artist_token", token);
    sessionStorage.setItem("artist_id", artist_id);
    sessionStorage.setItem("artist_slug", slug);

    setArtistToken(token);
    setArtistId(artist_id);
    setArtistSlug(slug);

    axios.defaults.headers.common["Authorization"] = `Bearer ${token}`;
  };

  // ✅ LOGOUT
  const artistLogout = () => {
    sessionStorage.removeItem("artist_token");
    sessionStorage.removeItem("artist_id");
    sessionStorage.removeItem("artist_slug");

    setArtistToken(null);
    setArtistId(null);
    setArtistSlug(null);

    delete axios.defaults.headers.common["Authorization"];

    window.location.href = "/";
  };

  const value = {
    artistToken,
    artistId,
    artistSlug,
    artistLogin,
    artistLogout,
    isArtist: !!artistToken,
    loaded,
  };

  if (!loaded) return null;

  return (
    <ArtistContext.Provider value={value}>
      {children}
    </ArtistContext.Provider>
  );
};

export const useArtistAuth = () => useContext(ArtistContext);

