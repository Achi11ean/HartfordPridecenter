import { createContext, useContext, useState, useEffect } from "react";

const AdminContext = createContext(null);

export const useAdmin = () => useContext(AdminContext);

export function AdminProvider({ children }) {

  const [adminId, setAdminId] = useState(null);
  const [token, setToken] = useState(null);
  const [loadingAuth, setLoadingAuth] = useState(true);

  // Load admin auth data from localStorage on mount
  useEffect(() => {
    const storedId = localStorage.getItem("adminId");
    const storedToken = localStorage.getItem("adminToken");

    if (storedId && storedToken) {
      setAdminId(Number(storedId));
      setToken(storedToken);
    }

    setLoadingAuth(false);
  }, []);

  // Login function (optional helper)
  const login = (id, jwtToken) => {
    setAdminId(id);
    setToken(jwtToken);

    localStorage.setItem("adminId", id);
    localStorage.setItem("adminToken", jwtToken);
  };

  // Logout function
  const logout = () => {
    setAdminId(null);
    setToken(null);

    localStorage.removeItem("adminId");
    localStorage.removeItem("adminToken");
  };

  return (
    <AdminContext.Provider
      value={{
        adminId,
        token,
        login,
        logout,
        loadingAuth
      }}
    >
      {children}
    </AdminContext.Provider>
  );
}
