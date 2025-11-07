class WebSocketManager {
  constructor(canvasManager) {
    this.canvasManager = canvasManager;
    this.ws = null;
    this.connected = false;
    this.userId = null;
    this.username = null;
    this.userColor = null;
    this.currentRoomId = null;
    this.currentRoomName = null;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 5;
    this.reconnectDelay = 2000;
    
    this.throttledCursorMove = throttle((x, y) => {
      this.sendCursorMove(x, y);
    }, 50);
    
    this.throttledDrawMove = throttle((x, y) => {
      this.send({
        type: 'draw:move',
        x: x,
        y: y
      });
    }, 16);
  }

  connect(username) {
    this.username = username;
    const wsUrl = getWebSocketUrl();
    
    try {
      this.ws = new WebSocket(wsUrl);
      this.setupEventHandlers();
    } catch (error) {
      console.error('Connection error:', error);
      this.handleConnectionError();
    }
  }

  setupEventHandlers() {
    this.ws.onopen = () => this.handleOpen();
    this.ws.onclose = () => this.handleClose();
    this.ws.onerror = (error) => this.handleError(error);
    this.ws.onmessage = (event) => this.handleMessage(event);
  }

  handleOpen() {
    this.connected = true;
    this.reconnectAttempts = 0;
    this.updateConnectionStatus(true);
    this.setupCanvasCallbacks();
  }

  handleClose() {
    this.connected = false;
    this.updateConnectionStatus(false);
    
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      
      setTimeout(() => {
        if (this.username) {
          this.connect(this.username);
        }
      }, this.reconnectDelay * this.reconnectAttempts);
    } else {
      showNotification('Connection lost. Please refresh the page.', 'error');
    }
  }

  handleError(error) {
    console.error('WebSocket error:', error);
    this.handleConnectionError();
  }

  handleConnectionError() {
    this.connected = false;
    this.updateConnectionStatus(false);
    showNotification('Connection error. Retrying...', 'error');
  }

  handleMessage(event) {
    try {
      const data = JSON.parse(event.data);
      
      switch (data.type) {
        case 'room:list':
          this.handleRoomList(data);
          break;
        case 'room:created':
          this.handleRoomCreated(data);
          break;
        case 'room:joined':
          this.handleRoomJoined(data);
          break;
        case 'room:error':
          this.handleRoomError(data);
          break;
        case 'user:joined':
          this.handleUserJoined(data);
          break;
        case 'user:join':
          this.handleUserJoin(data);
          break;
        case 'user:left':
          this.handleUserLeft(data);
          break;
        case 'state:sync':
          this.handleStateSync(data);
          break;
        case 'draw:start':
          this.handleDrawStart(data);
          break;
        case 'draw:move':
          this.handleDrawMove(data);
          break;
        case 'stroke:add':
          this.handleStrokeAdd(data);
          break;
        case 'stroke:undo':
          this.handleStrokeUndo(data);
          break;
        case 'stroke:redo':
          this.handleStrokeRedo(data);
          break;
        case 'cursor:move':
          this.handleCursorMove(data);
          break;
        default:
          console.warn('Unknown message type:', data.type);
      }
    } catch (error) {
      console.error('Error parsing message:', error);
    }
  }

  requestRoomList() {
    this.send({ type: 'room:list' });
  }

  createRoom(roomName) {
    this.send({
      type: 'room:create',
      roomName: roomName,
      username: this.username
    });
  }

  joinRoom(roomId) {
    this.send({
      type: 'room:join',
      roomId: roomId,
      username: this.username
    });
  }

  handleRoomList(data) {
    if (this.onRoomListReceived) {
      this.onRoomListReceived(data.rooms);
    }
  }

  handleRoomCreated(data) {
    showNotification(`Room "${data.room.roomName}" created!`, 'success');
    this.joinRoom(data.room.roomId);
  }

  handleRoomJoined(data) {
    this.userId = data.userId;
    this.userColor = data.color;
    this.currentRoomId = data.room.roomId;
    this.currentRoomName = data.room.roomName;
    
    this.canvasManager.setUser(this.userId, this.userColor);
    
    const roomNameEl = document.getElementById('currentRoomName');
    if (roomNameEl) {
      roomNameEl.textContent = this.currentRoomName;
    }
    
    showNotification(`Joined "${this.currentRoomName}"`, 'success');
  }

  handleRoomError(data) {
    console.error('Room error:', data.message);
    showNotification(data.message, 'error');
  }

  handleUserJoined(data) {
    this.userId = data.userId;
    this.userColor = data.color;
    this.canvasManager.setUser(this.userId, this.userColor);
  }

  handleUserJoin(data) {
    showNotification(`${data.username} joined`, 'info');
    this.updateUserList(data.users, data.userCount);
  }

  handleUserLeft(data) {
    showNotification(`${data.username} left`, 'info');
    this.canvasManager.removeRemoteCursor(data.userId);
    this.updateUserList(data.users, data.userCount);
  }

  handleStateSync(data) {
    this.canvasManager.syncStrokes(data.strokes);
    this.updateUserList(data.users, data.userCount);
    
    const loadingOverlay = document.getElementById('loadingOverlay');
    if (loadingOverlay) {
      loadingOverlay.classList.add('hidden');
    }
  }

  handleDrawStart(data) {
  }

  handleDrawMove(data) {
  }

  handleStrokeAdd(data) {
    this.canvasManager.addRemoteStroke(data.stroke);
  }

  handleStrokeUndo(data) {
    this.canvasManager.undoStroke(data.strokeId);
    showNotification('Stroke undone', 'info');
  }

  handleStrokeRedo(data) {
    this.canvasManager.redoStroke(data.stroke);
    showNotification('Stroke redone', 'info');
  }

  handleCursorMove(data) {
    if (data.userId !== this.userId) {
      this.canvasManager.updateRemoteCursor(
        data.userId,
        data.x,
        data.y,
        data.username,
        data.color
      );
    }
  }

  setupCanvasCallbacks() {
    this.canvasManager.onDrawStart = (stroke) => {
      this.send({
        type: 'draw:start',
        strokeId: stroke.id,
        tool: stroke.tool,
        color: stroke.color,
        width: stroke.width
      });
    };

    this.canvasManager.onDrawMove = (pos) => {
      this.throttledDrawMove(pos.x, pos.y);
    };

    this.canvasManager.onDrawEnd = (stroke) => {
      this.send({
        type: 'draw:end',
        strokeId: stroke.id
      });
    };

    this.setupCursorTracking();
  }

  setupCursorTracking() {
    const canvas = this.canvasManager.canvas;
    
    canvas.addEventListener('mousemove', (e) => {
      if (!this.connected) return;
      
      const pos = getCanvasCoordinates(canvas, e);
      this.throttledCursorMove(pos.x, pos.y);
    });
  }

  sendCursorMove(x, y) {
    this.send({
      type: 'cursor:move',
      x: x,
      y: y
    });
  }

  sendUndo() {
    this.send({ type: 'stroke:undo' });
  }

  sendRedo() {
    this.send({ type: 'stroke:redo' });
  }

  send(data) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data));
    } else {
      console.warn('Cannot send, not connected');
    }
  }

  updateConnectionStatus(connected) {
    const statusDot = document.querySelector('.status-dot');
    const statusText = document.getElementById('statusText');
    
    if (statusDot && statusText) {
      if (connected) {
        statusDot.classList.remove('disconnected');
        statusDot.classList.add('connected');
        statusText.textContent = 'Connected';
      } else {
        statusDot.classList.remove('connected');
        statusDot.classList.add('disconnected');
        statusText.textContent = 'Disconnected';
      }
    }
  }

  updateUserList(users, userCount) {
    const userList = document.getElementById('userList');
    const userCountEl = document.getElementById('userCount');
    
    if (userCountEl) {
      userCountEl.textContent = userCount;
    }
    
    if (userList) {
      userList.innerHTML = '';
      
      users.forEach(user => {
        const userItem = document.createElement('div');
        userItem.className = 'user-item';
        
        if (user.id === this.userId) {
          userItem.classList.add('self');
        }
        
        userItem.innerHTML = `
          <div class="user-color-dot" style="background-color: ${user.color}"></div>
          <span class="user-name">${user.username}</span>
          ${user.id === this.userId ? '<span class="user-badge">YOU</span>' : ''}
        `;
        
        userList.appendChild(userItem);
      });
    }
  }

  disconnect() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
  }

  isConnected() {
    return this.connected && this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  getCurrentRoom() {
    return {
      roomId: this.currentRoomId,
      roomName: this.currentRoomName
    };
  }
}