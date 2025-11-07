class Room {
  constructor(roomId, roomName, createdBy) {
    this.roomId = roomId;
    this.roomName = roomName;
    this.createdBy = createdBy;
    this.createdAt = Date.now();
    this.users = new Map();
    this.usedColorIndices = new Set();
    
    this.availableColors = [
      '#FF6B6B', '#4ECDC4', '#45B7D1', '#FFA07A', '#98D8C8',
      '#F7DC6F', '#BB8FCE', '#85C1E2', '#F8B739', '#52B788',
      '#FF8C42', '#6A4C93', '#1982C4', '#FF595E', '#8AC926'
    ];
  }

  assignColor() {
    for (let i = 0; i < this.availableColors.length; i++) {
      if (!this.usedColorIndices.has(i)) {
        this.usedColorIndices.add(i);
        return this.availableColors[i];
      }
    }
    const randomIndex = Math.floor(Math.random() * this.availableColors.length);
    return this.availableColors[randomIndex];
  }

  releaseColor(color) {
    const index = this.availableColors.indexOf(color);
    if (index !== -1) {
      this.usedColorIndices.delete(index);
    }
  }

  addUser(userId, username, ws) {
    const color = this.assignColor();
    const user = {
      id: userId,
      username: username,
      color: color,
      ws: ws,
      cursor: { x: 0, y: 0 },
      joinedAt: Date.now()
    };
    this.users.set(userId, user);
    return user;
  }

  removeUser(userId) {
    const user = this.users.get(userId);
    if (user) {
      this.releaseColor(user.color);
      this.users.delete(userId);
      return user;
    }
    return null;
  }

  getUser(userId) {
    return this.users.get(userId) || null;
  }

  getAllUsers() {
    return Array.from(this.users.values()).map(user => ({
      id: user.id,
      username: user.username,
      color: user.color,
      cursor: user.cursor
    }));
  }

  updateCursor(userId, position) {
    const user = this.users.get(userId);
    if (user) {
      user.cursor = position;
    }
  }

  findUserByConnection(ws) {
    for (const user of this.users.values()) {
      if (user.ws === ws) {
        return user;
      }
    }
    return null;
  }

  broadcastToOthers(ws, message) {
    const messageStr = JSON.stringify(message);
    let broadcastCount = 0;
    
    this.users.forEach(user => {
      if (user.ws !== ws && user.ws.readyState === 1) {
        try {
          user.ws.send(messageStr);
          broadcastCount++;
        } catch (error) {
          console.error(`Failed to broadcast in room ${this.roomId}:`, error.message);
        }
      }
    });
    
    return broadcastCount;
  }

  broadcastToAll(message) {
    const messageStr = JSON.stringify(message);
    let broadcastCount = 0;
    
    this.users.forEach(user => {
      if (user.ws.readyState === 1) {
        try {
          user.ws.send(messageStr);
          broadcastCount++;
        } catch (error) {
          console.error(`Failed to broadcast in room ${this.roomId}:`, error.message);
        }
      }
    });
    
    return broadcastCount;
  }

  getUserCount() {
    return this.users.size;
  }

  getInfo() {
    return {
      roomId: this.roomId,
      roomName: this.roomName,
      createdBy: this.createdBy,
      createdAt: this.createdAt,
      userCount: this.users.size,
      users: this.getAllUsers()
    };
  }
}

class RoomManager {
  constructor() {
    this.rooms = new Map();
    this.userToRoom = new Map();
    this.userIdCounter = 0;
  }

  generateUserId() {
    this.userIdCounter++;
    return `user_${this.userIdCounter}_${Date.now()}`;
  }

  generateRoomId() {
    return `room_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  createRoom(roomName, createdBy) {
    const roomId = this.generateRoomId();
    const room = new Room(roomId, roomName, createdBy);
    this.rooms.set(roomId, room);
    console.log(`Room created: ${roomName} (${roomId})`);
    return room;
  }

  getRoom(roomId) {
    return this.rooms.get(roomId) || null;
  }

  getOrCreateDefaultRoom() {
    const defaultRoomId = 'default';
    let room = this.rooms.get(defaultRoomId);
    
    if (!room) {
      room = new Room(defaultRoomId, 'Main Canvas', 'system');
      this.rooms.set(defaultRoomId, room);
      console.log('Default room created');
    }
    
    return room;
  }

  addUserToRoom(roomId, username, ws) {
    const userId = this.generateUserId();
    let room = this.getRoom(roomId);
    
    if (!room) {
      if (roomId === 'default') {
        room = this.getOrCreateDefaultRoom();
      } else {
        console.warn(`Room ${roomId} not found`);
        return null;
      }
    }
    
    const user = room.addUser(userId, username, ws);
    this.userToRoom.set(userId, roomId);
    
    console.log(`User ${username} (${userId}) joined room ${room.roomName}`);
    return { user, room };
  }

  removeUser(userId) {
    const roomId = this.userToRoom.get(userId);
    if (!roomId) return null;
    
    const room = this.getRoom(roomId);
    if (!room) return null;
    
    const user = room.removeUser(userId);
    this.userToRoom.delete(userId);
    
    if (room.getUserCount() === 0 && roomId !== 'default') {
      this.rooms.delete(roomId);
      console.log(`Room ${room.roomName} deleted (empty)`);
    }
    
    return { user, room };
  }

  getUserRoom(userId) {
    const roomId = this.userToRoom.get(userId);
    return roomId ? this.getRoom(roomId) : null;
  }

  getAllRooms() {
    return Array.from(this.rooms.values()).map(room => ({
      roomId: room.roomId,
      roomName: room.roomName,
      userCount: room.getUserCount(),
      createdAt: room.createdAt
    }));
  }

  findUserByConnection(ws) {
    for (const room of this.rooms.values()) {
      const user = room.findUserByConnection(ws);
      if (user) {
        return { user, room };
      }
    }
    return null;
  }

  getRoomCount() {
    return this.rooms.size;
  }

  roomExists(roomId) {
    return this.rooms.has(roomId);
  }
}

module.exports = { RoomManager, Room };