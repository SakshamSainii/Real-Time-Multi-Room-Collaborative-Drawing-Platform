let canvasManager;
let wsManager;
let currentUsername = null;

function initializeApp() {
  console.log('='.repeat(50));
  console.log('🎨 Collaborative Canvas - Multi-Room');
  console.log('='.repeat(50));
  
  canvasManager = new CanvasManager('drawingCanvas', 'cursorCanvas');
  
  setupToolbarEvents();
  setupModalEvents();
  setupRoomEvents();
  setupKeyboardShortcuts();
  
  showUsernameModal();
  
  console.log('[Main] Application initialized');
}

function setupToolbarEvents() {
  const brushBtn = document.getElementById('brushBtn');
  const eraserBtn = document.getElementById('eraserBtn');
  
  brushBtn.addEventListener('click', () => {
    setActiveTool('brush');
    canvasManager.setTool('brush');
  });
  
  eraserBtn.addEventListener('click', () => {
    setActiveTool('eraser');
    canvasManager.setTool('eraser');
  });
  
  const colorPicker = document.getElementById('colorPicker');
  const colorDisplay = document.getElementById('colorDisplay');
  
  colorPicker.addEventListener('input', (e) => {
    const color = e.target.value;
    canvasManager.setColor(color);
    colorDisplay.style.background = color;
  });
  
  colorDisplay.style.background = colorPicker.value;
  
  const strokeWidth = document.getElementById('strokeWidth');
  const widthDisplay = document.getElementById('widthDisplay');
  
  strokeWidth.addEventListener('input', (e) => {
    const width = parseInt(e.target.value);
    canvasManager.setWidth(width);
    widthDisplay.textContent = width;
  });
  
  const undoBtn = document.getElementById('undoBtn');
  undoBtn.addEventListener('click', () => {
    if (wsManager && wsManager.isConnected()) {
      wsManager.sendUndo();
    } else {
      showNotification('Not connected to server', 'error');
    }
  });
  
  const redoBtn = document.getElementById('redoBtn');
  redoBtn.addEventListener('click', () => {
    if (wsManager && wsManager.isConnected()) {
      wsManager.sendRedo();
    } else {
      showNotification('Not connected to server', 'error');
    }
  });
  
  const toggleUserPanel = document.getElementById('toggleUserPanel');
  const userPanel = document.getElementById('userPanel');
  
  toggleUserPanel.addEventListener('click', () => {
    userPanel.classList.toggle('collapsed');
    toggleUserPanel.textContent = userPanel.classList.contains('collapsed') ? '+' : '−';
  });
  
  console.log('[Main] Toolbar events initialized');
}

function setActiveTool(tool) {
  const brushBtn = document.getElementById('brushBtn');
  const eraserBtn = document.getElementById('eraserBtn');
  
  brushBtn.classList.remove('active');
  eraserBtn.classList.remove('active');
  
  if (tool === 'brush') {
    brushBtn.classList.add('active');
  } else if (tool === 'eraser') {
    eraserBtn.classList.add('active');
  }
}

function setupModalEvents() {
  const usernameModal = document.getElementById('usernameModal');
  const usernameInput = document.getElementById('usernameInput');
  const joinBtn = document.getElementById('joinBtn');
  
  const savedUsername = Storage.get('username', '');
  if (savedUsername) {
    usernameInput.value = savedUsername;
  }
  
  joinBtn.addEventListener('click', () => {
    handleUsernameSubmit();
  });
  
  usernameInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      handleUsernameSubmit();
    }
  });
  
  function handleUsernameSubmit() {
    const username = usernameInput.value.trim();
    
    if (username.length === 0) {
      showNotification('Please enter a username', 'error');
      return;
    }
    
    if (username.length > 20) {
      showNotification('Username too long (max 20 characters)', 'error');
      return;
    }
    
    Storage.set('username', username);
    currentUsername = username;
    
    usernameModal.classList.add('hidden');
    
    showRoomModal();
  }
}

function setupRoomEvents() {
  const switchRoomBtn = document.getElementById('switchRoomBtn');
  const roomModal = document.getElementById('roomModal');
  
  switchRoomBtn.addEventListener('click', () => {
    showRoomModal();
  });
  
  const createRoomBtn = document.getElementById('createRoomBtn');
  const newRoomNameInput = document.getElementById('newRoomName');
  
  createRoomBtn.addEventListener('click', () => {
    const roomName = newRoomNameInput.value.trim();
    
    if (roomName.length === 0) {
      showNotification('Please enter a room name', 'error');
      return;
    }
    
    if (roomName.length > 30) {
      showNotification('Room name too long (max 30 characters)', 'error');
      return;
    }
    
    wsManager.createRoom(roomName);
    newRoomNameInput.value = '';
    hideRoomModal();
  });
  
  newRoomNameInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      createRoomBtn.click();
    }
  });
  
  const joinDefaultRoomBtn = document.getElementById('joinDefaultRoomBtn');
  joinDefaultRoomBtn.addEventListener('click', () => {
    joinDefaultRoom();
  });
  
  roomModal.addEventListener('click', (e) => {
    if (e.target === roomModal) {
      hideRoomModal();
    }
  });
  
  console.log('[Main] Room events initialized');
}

function showUsernameModal() {
  const modal = document.getElementById('usernameModal');
  const input = document.getElementById('usernameInput');
  
  modal.classList.remove('hidden');
  setTimeout(() => input.focus(), 100);
}

function showRoomModal() {
  if (!wsManager) {
    connectToServer(currentUsername);
  }
  
  const modal = document.getElementById('roomModal');
  modal.classList.remove('hidden');
  
  if (wsManager && wsManager.isConnected()) {
    wsManager.requestRoomList();
  } else {
    setTimeout(() => {
      if (wsManager && wsManager.isConnected()) {
        wsManager.requestRoomList();
      }
    }, 1000);
  }
}

function hideRoomModal() {
  const modal = document.getElementById('roomModal');
  modal.classList.add('hidden');
}

function displayRoomList(rooms) {
  const container = document.getElementById('roomListContainer');
  
  if (rooms.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <p>No active rooms. Create one to get started!</p>
      </div>
    `;
    return;
  }
  
  const roomList = document.createElement('div');
  roomList.className = 'room-list';
  
  rooms.forEach(room => {
    const roomItem = document.createElement('div');
    roomItem.className = 'room-item';
    
    roomItem.innerHTML = `
      <div class="room-item-info">
        <div class="room-item-name">${escapeHtml(room.roomName)}</div>
        <div class="room-item-meta">
          <span class="room-item-users">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
              <circle cx="9" cy="7" r="4"></circle>
            </svg>
            ${room.userCount} user${room.userCount !== 1 ? 's' : ''}
          </span>
        </div>
      </div>
      <button class="room-join-btn" data-room-id="${room.roomId}">Join</button>
    `;
    
    const joinBtn = roomItem.querySelector('.room-join-btn');
    joinBtn.addEventListener('click', () => {
      wsManager.joinRoom(room.roomId);
      hideRoomModal();
    });
    
    roomList.appendChild(roomItem);
  });
  
  container.innerHTML = '';
  container.appendChild(roomList);
}

function joinDefaultRoom() {
  wsManager.joinRoom('default');
  hideRoomModal();
}

function connectToServer(username) {
  console.log(`[Main] Connecting as ${username}...`);
  
  wsManager = new WebSocketManager(canvasManager);
  wsManager.connect(username);
  
  wsManager.onRoomListReceived = (rooms) => {
    displayRoomList(rooms);
  };
}

function setupKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    
    if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
      e.preventDefault();
      if (wsManager && wsManager.isConnected()) {
        wsManager.sendUndo();
      }
    }
    
    if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.key === 'z' && e.shiftKey))) {
      e.preventDefault();
      if (wsManager && wsManager.isConnected()) {
        wsManager.sendRedo();
      }
    }
    
    if (e.key === 'b' || e.key === 'B') {
      setActiveTool('brush');
      canvasManager.setTool('brush');
    }
    
    if (e.key === 'e' || e.key === 'E') {
      setActiveTool('eraser');
      canvasManager.setTool('eraser');
    }
    
    if (e.key === 'r' || e.key === 'R') {
      const roomModal = document.getElementById('roomModal');
      const usernameModal = document.getElementById('usernameModal');
      
      if (roomModal.classList.contains('hidden') && usernameModal.classList.contains('hidden')) {
        showRoomModal();
      }
    }
    
    if (e.key === '[') {
      const strokeWidth = document.getElementById('strokeWidth');
      const newWidth = Math.max(1, parseInt(strokeWidth.value) - 1);
      strokeWidth.value = newWidth;
      canvasManager.setWidth(newWidth);
      document.getElementById('widthDisplay').textContent = newWidth;
    }
    
    if (e.key === ']') {
      const strokeWidth = document.getElementById('strokeWidth');
      const newWidth = Math.min(50, parseInt(strokeWidth.value) + 1);
      strokeWidth.value = newWidth;
      canvasManager.setWidth(newWidth);
      document.getElementById('widthDisplay').textContent = newWidth;
    }
    
    if (e.key === 'Escape') {
      const roomModal = document.getElementById('roomModal');
      if (!roomModal.classList.contains('hidden')) {
        hideRoomModal();
      }
    }
  });
  
  console.log('[Main] Keyboard shortcuts initialized');
  console.log('[Main] Shortcuts: B=Brush, E=Eraser, R=Rooms, Ctrl+Z=Undo, Ctrl+Y=Redo, [/]=Size');
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    console.log('[Main] Page hidden');
  } else {
    console.log('[Main] Page visible');
  }
});

window.addEventListener('beforeunload', () => {
  if (wsManager) {
    wsManager.disconnect();
  }
  if (canvasManager) {
    canvasManager.destroy();
  }
});

window.addEventListener('error', (event) => {
  console.error('[Main] Global error:', event.error);
});

window.addEventListener('unhandledrejection', (event) => {
  console.error('[Main] Unhandled promise rejection:', event.reason);
});

if (window.location.hostname === 'localhost') {
  window.addEventListener('load', () => {
    setTimeout(() => {
      const perfData = window.performance.timing;
      const pageLoadTime = perfData.loadEventEnd - perfData.navigationStart;
      console.log(`📊 Page load time: ${pageLoadTime}ms`);
    }, 0);
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializeApp);
} else {
  initializeApp();
}

if (window.location.hostname === 'localhost') {
  window.debug = {
    canvas: () => canvasManager,
    ws: () => wsManager,
    strokes: () => canvasManager.strokes,
    clear: () => canvasManager.clear(),
    reconnect: () => {
      if (wsManager && currentUsername) {
        wsManager.disconnect();
        setTimeout(() => wsManager.connect(currentUsername), 1000);
      }
    },
    room: () => wsManager ? wsManager.getCurrentRoom() : null
  };
  console.log('[Main] Debug tools available via window.debug');
}