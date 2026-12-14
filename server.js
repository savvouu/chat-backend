const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors());

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  },
  maxHttpBufferSize: 5e6
});

let waitingUsers = [];
const activePairs = new Map();

function broadcastOnlineCount() {
  io.emit('online-count', io.engine.clientsCount);
}

function unpairUser(socket) {
  waitingUsers = waitingUsers.filter((u) => u.socket.id !== socket.id);

  const partner = activePairs.get(socket.id);
  if (partner) {
    activePairs.delete(socket.id);
    activePairs.delete(partner.id);
    partner.emit('partner-disconnected');
  }
}

io.on('connection', (socket) => {
  broadcastOnlineCount();

  socket.on('start-searching', (interests = []) => {
    unpairUser(socket);

    const cleanInterests = Array.isArray(interests)
      ? interests.map((i) => String(i).toLowerCase().trim()).filter(Boolean)
      : [];

    let matchIndex = -1;
    if (cleanInterests.length > 0) {
      matchIndex = waitingUsers.findIndex((u) =>
        u.interests.some((tag) => cleanInterests.includes(tag))
      );
    }
    if (matchIndex === -1 && waitingUsers.length > 0) {
      matchIndex = 0;
    }

    if (matchIndex !== -1) {
      const partnerEntry = waitingUsers.splice(matchIndex, 1)[0];
      const partner = partnerEntry.socket;

      activePairs.set(socket.id, partner);
      activePairs.set(partner.id, socket);

      socket.emit('matched');
      partner.emit('matched');
    } else {
      waitingUsers.push({ socket, interests: cleanInterests });
      socket.emit('waiting');
    }
  });

  socket.on('message', (data) => {
    const partner = activePairs.get(socket.id);
    if (partner) {
      partner.emit('message', data);
    }
  });

  socket.on('typing', (isTyping) => {
    const partner = activePairs.get(socket.id);
    if (partner) {
      partner.emit('typing', isTyping);
    }
  });

  socket.on('skip', () => {
    unpairUser(socket);
  });

  socket.on('disconnect', () => {
    unpairUser(socket);
    broadcastOnlineCount();
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
