import React, { createContext, useContext, useEffect, useRef, useState, useMemo } from 'react';
import { io } from 'socket.io-client';
import { AuthContext } from './AuthContext';

const SOCKET_URL = 'https://api.kampuscart.site';

export const SocketContext = createContext({
  socketRef: { current: null },
  connected: false,
  onlineUsers: new Set(),
});


export const SocketProvider = ({ children }) => {
  const { currentUser, userToken } = useContext(AuthContext);

  // Use a ref so the socket object is always accessible without triggering re-renders
  const socketRef = useRef(null);
  // Use state only for things components need to re-render on
  const [connected, setConnected] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState([]);
  const onlineUsers = useMemo(() => new Set(onlineUserIds), [onlineUserIds]);

  const userId = currentUser?._id || currentUser?.id;

  useEffect(() => {
    if (!userId || !userToken) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      setConnected(false);
      setOnlineUserIds([]);
      return;
    }

    console.log('[SocketContext] Creating socket for user:', userId);

    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      console.log('[SocketContext] Socket connected, id:', socket.id);
      setConnected(true);
      socket.emit('setup', { _id: String(userId) });
    });

    socket.on('connected', () => {
      console.log('[SocketContext] Server acknowledged setup');
    });

    socket.on('online_users', (userIds) => {
      console.log('[SocketContext] online_users received:', userIds);
      setOnlineUserIds(userIds.map(String));
    });

    // In-app toast banners removed — system push notifications handle all alerts.

    socket.on('disconnect', (reason) => {
      console.log('[SocketContext] Socket disconnected:', reason);
      setConnected(false);
    });

    socket.on('connect_error', (e) => {
      console.warn('[SocketContext] connect_error:', e.message);
    });

    return () => {
      console.log('[SocketContext] Cleaning up socket');
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
      setOnlineUserIds([]);
    };
  }, [userId, userToken]);

  return (
    <SocketContext.Provider value={{ socketRef, connected, onlineUsers }}>
      {children}
    </SocketContext.Provider>
  );
};
