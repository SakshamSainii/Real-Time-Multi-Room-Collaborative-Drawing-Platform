const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const { DrawingStateManager } = require('./drawing-state');
const { RoomManager } = require('./rooms');

const drawingStateManager = new DrawingStateManager();
const roomManager = new RoomManager();

const PORT = process.env.PORT || 3000;
const CLIENT_DIR = path.join(__dirname, '../client');

const server = http.createServer((req, res) => {
  let filePath = path.join(CLIENT_DIR, req.url === '/' ? 'index.html' : req.url);
  
  const extname = path.extname(filePath);
  const contentTypeMap = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpg',
    '.svg': 'image/svg+xml'
  };
  
  const contentType = contentTypeMap[extname] || 'application/octet-stream';
  
  fs.readFile(filePath, (error, content) => {
    if (error) {
      if (error.code === 'ENOENT') {
        res.writeHead(404, { 'Content-Type': 'text/html' });
        res.end('<h1>404 - File Not Found</h1>', 'utf-8');
      } else {
        res.writeHead(500);
        res.end('Server Error: ' + error.code);
      }
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content, 'utf-8');
    }
  });
});

const wss = new WebSocket.Server({ server });

console.log('='.repeat(50));
console.log('🎨 Collaborative Canvas Server - Multi-Room');
console.log('='.repeat(50));

wss.on('connection', (ws) => {
  console.log('\nNew connection');
  
  let currentUser = null;
  let currentRoom = null;

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      
      switch (data.type) {
        case 'room:list':
          handleRoomList(ws);
          break;
        case 'room:create':
          handleRoomCreate(ws, data);
          break;
        case 'room:join':
          handleRoomJoin(ws, data);
          break;
        case 'user:join':
          handleUserJoin(ws, data);
          break;
        case 'draw:start':
          handleDrawStart(ws, data);
          break;
        case 'draw:move':
          handleDrawMove(ws, data);
          break;
        case 'draw:end':
          handleDrawEnd(ws, data);
          break;
        case 'cursor:move':
          handleCursorMove(ws, data);
          break;
        case 'stroke:undo':
          handleUndo(ws);
          break;
        case 'stroke:redo':
          handleRedo(ws);
          break;
        default:
          console.warn(`Unknown message: ${data.type}`);
      }
    } catch (error) {
      console.error('Error parsing message:', error);
    }
  });

  ws.on('close', () => {
    if (currentUser && currentRoom) {
      console.log(`User disconnected: ${currentUser.username} from room ${currentRoom.roomName}`);
      
      const result = roomManager.removeUser(currentUser.id);
      
      if (result) {
        result.room.broadcastToAll({
          type: 'user:left',
          userId: currentUser.id,
          username: currentUser.username,
          users: result.room.getAllUsers(),
          userCount: result.room.getUserCount()
        });
        
        if (result.room.getUserCount() === 0 && result.room.roomId !== 'default') {
          drawingStateManager.deleteState(result.room.roomId);
        }
      }
    }
  });

  ws.on('error', (error) => {
    console.error('WebSocket error:', error);
  });

  function handleRoomList(ws) {
    const rooms = roomManager.getAllRooms();
    ws.send(JSON.stringify({
      type: 'room:list',
      rooms: rooms
    }));
    console.log(`Sent room list: ${rooms.length} rooms`);
  }

  function handleRoomCreate(ws, data) {
    const roomName = data.roomName || 'Untitled Room';
    const createdBy = data.username || 'Anonymous';
    
    const room = roomManager.createRoom(roomName, createdBy);
    
    ws.send(JSON.stringify({
      type: 'room:created',
      room: {
        roomId: room.roomId,
        roomName: room.roomName,
        userCount: 0
      }
    }));
    
    console.log(`Room created: ${roomName} (${room.roomId})`);
  }

  function handleRoomJoin(ws, data) {
    const roomId = data.roomId || 'default';
    const username = data.username || 'Anonymous';
    
    const result = roomManager.addUserToRoom(roomId, username, ws);
    
    if (!result) {
      ws.send(JSON.stringify({
        type: 'room:error',
        message: 'Room not found'
      }));
      return;
    }
    
    currentUser = result.user;
    currentRoom = result.room;
    
    const drawingState = drawingStateManager.getOrCreateState(roomId);
    
    ws.send(JSON.stringify({
      type: 'room:joined',
      userId: currentUser.id,
      username: currentUser.username,
      color: currentUser.color,
      room: {
        roomId: currentRoom.roomId,
        roomName: currentRoom.roomName,
        userCount: currentRoom.getUserCount()
      }
    }));
    
    ws.send(JSON.stringify({
      type: 'state:sync',
      strokes: drawingState.getAllStrokes(),
      users: currentRoom.getAllUsers(),
      userCount: currentRoom.getUserCount()
    }));
    
    currentRoom.broadcastToOthers(ws, {
      type: 'user:join',
      userId: currentUser.id,
      username: currentUser.username,
      color: currentUser.color,
      users: currentRoom.getAllUsers(),
      userCount: currentRoom.getUserCount()
    });
    
    console.log(`${username} joined room ${currentRoom.roomName} (${currentRoom.getUserCount()} users)`);
  }

  function handleUserJoin(ws, data) {
    handleRoomJoin(ws, {
      roomId: 'default',
      username: data.username
    });
  }

  function handleDrawStart(ws, data) {
    if (!currentUser || !currentRoom) return;
    
    const drawingState = drawingStateManager.getState(currentRoom.roomId);
    if (!drawingState) return;
    
    const strokeData = {
      id: data.strokeId,
      userId: currentUser.id,
      tool: data.tool || 'brush',
      color: data.color || currentUser.color,
      width: data.width || 2,
      points: []
    };
    
    drawingState.startStroke(currentUser.id, strokeData);
    
    currentRoom.broadcastToOthers(ws, {
      type: 'draw:start',
      ...strokeData
    });
  }

  function handleDrawMove(ws, data) {
    if (!currentUser || !currentRoom) return;
    
    const drawingState = drawingStateManager.getState(currentRoom.roomId);
    if (!drawingState) return;
    
    const point = { x: data.x, y: data.y };
    drawingState.addPointToActiveStroke(currentUser.id, point);
    
    currentRoom.broadcastToOthers(ws, {
      type: 'draw:move',
      userId: currentUser.id,
      x: data.x,
      y: data.y
    });
  }

  function handleDrawEnd(ws, data) {
    if (!currentUser || !currentRoom) return;
    
    const drawingState = drawingStateManager.getState(currentRoom.roomId);
    if (!drawingState) return;
    
    const completedStroke = drawingState.endStroke(currentUser.id);
    
    if (completedStroke) {
      currentRoom.broadcastToOthers(ws, {
        type: 'stroke:add',
        stroke: completedStroke
      });
      
      console.log(`Stroke in room ${currentRoom.roomName}: ${completedStroke.id}`);
    }
  }

  function handleCursorMove(ws, data) {
    if (!currentUser || !currentRoom) return;
    
    const position = { x: data.x, y: data.y };
    currentRoom.updateCursor(currentUser.id, position);
    
    currentRoom.broadcastToOthers(ws, {
      type: 'cursor:move',
      userId: currentUser.id,
      username: currentUser.username,
      color: currentUser.color,
      x: data.x,
      y: data.y
    });
  }

  function handleUndo(ws) {
    if (!currentRoom) return;
    
    const drawingState = drawingStateManager.getState(currentRoom.roomId);
    if (!drawingState) return;
    
    const removedStroke = drawingState.undo();
    
    if (removedStroke) {
      currentRoom.broadcastToAll({
        type: 'stroke:undo',
        strokeId: removedStroke.id
      });
      
      console.log(`Undo in room ${currentRoom.roomName}: ${removedStroke.id}`);
    } else {
      ws.send(JSON.stringify({
        type: 'undo:failed',
        message: 'No strokes to undo'
      }));
    }
  }

  function handleRedo(ws) {
    if (!currentRoom) return;
    
    const drawingState = drawingStateManager.getState(currentRoom.roomId);
    if (!drawingState) return;
    
    const restoredStroke = drawingState.redo();
    
    if (restoredStroke) {
      currentRoom.broadcastToAll({
        type: 'stroke:redo',
        stroke: restoredStroke
      });
      
      console.log(`Redo in room ${currentRoom.roomName}: ${restoredStroke.id}`);
    } else {
      ws.send(JSON.stringify({
        type: 'redo:failed',
        message: 'No strokes to redo'
      }));
    }
  }
});

server.listen(PORT, () => {
  console.log(`\n✓ Server running on port ${PORT}`);
  console.log(`✓ Open http://localhost:${PORT} to access`);
  console.log(`✓ WebSocket server ready for multi-room connections`);
  console.log('='.repeat(50));
  console.log('\n📊 Monitoring connections...\n');
});

process.on('SIGTERM', () => {
  console.log('\nSIGTERM received, closing...');
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});