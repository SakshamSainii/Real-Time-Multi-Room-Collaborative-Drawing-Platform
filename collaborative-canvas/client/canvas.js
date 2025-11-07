class CanvasManager {
  constructor(canvasId, cursorCanvasId) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas.getContext('2d');
    this.cursorCanvas = document.getElementById(cursorCanvasId);
    this.cursorCtx = this.cursorCanvas.getContext('2d');
    
    this.isDrawing = false;
    this.currentStroke = null;
    this.strokes = []; 
    this.tempPoints = []; 
    
    this.tool = 'brush'; 
    this.color = '#000000';
    this.width = 3;
    
    this.userId = null;
    this.userColor = null;
    
    this.remoteCursors = new Map(); 
    
    this.needsRedraw = false;
    this.animationFrameId = null;
    
    this.initializeCanvas();
    this.setupEventListeners();
    this.startRenderLoop();
    
    console.log('[Canvas] Initialized');
  }

  initializeCanvas() {
    this.resizeCanvas();
    
    this.ctx.fillStyle = '#ffffff';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
  }

  resizeCanvas() {
    const container = this.canvas.parentElement;
    const rect = container.getBoundingClientRect();
    
    let imageData = null;
    if (this.canvas.width > 0 && this.canvas.height > 0) {
      imageData = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
    }
    
    this.canvas.width = rect.width;
    this.canvas.height = rect.height;
    this.cursorCanvas.width = rect.width;
    this.cursorCanvas.height = rect.height;
    
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
    
    this.ctx.fillStyle = '#ffffff';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    
    if (imageData) {
      this.ctx.putImageData(imageData, 0, 0);
    }
    
    this.redrawAll();
    
    console.log(`[Canvas] Resized to ${this.canvas.width}x${this.canvas.height}`);
  }

  setupEventListeners() {
    this.canvas.addEventListener('mousedown', (e) => this.startDraw(e));
    this.canvas.addEventListener('mousemove', (e) => this.moveDraw(e));
    this.canvas.addEventListener('mouseup', (e) => this.endDraw(e));
    this.canvas.addEventListener('mouseleave', (e) => this.endDraw(e));
    
    this.canvas.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.startDraw(e);
    }, { passive: false });
    
    this.canvas.addEventListener('touchmove', (e) => {
      e.preventDefault();
      this.moveDraw(e);
    }, { passive: false });
    
    this.canvas.addEventListener('touchend', (e) => {
      e.preventDefault();
      this.endDraw(e);
    }, { passive: false });
    
    window.addEventListener('resize', debounce(() => this.resizeCanvas(), 250));
  }

  startDraw(event) {
    if (!this.userId) return;
    
    this.isDrawing = true;
    const pos = getCanvasCoordinates(this.canvas, event);
    
    this.currentStroke = {
      id: generateId(),
      userId: this.userId,
      tool: this.tool,
      color: this.tool === 'eraser' ? '#ffffff' : this.color,
      width: this.width,
      points: [pos]
    };
    
    this.tempPoints = [pos];
    
    if (this.onDrawStart) {
      this.onDrawStart(this.currentStroke);
    }
  }

  moveDraw(event) {
    if (!this.isDrawing || !this.currentStroke) return;
    
    const pos = getCanvasCoordinates(this.canvas, event);
    
    this.currentStroke.points.push(pos);
    this.tempPoints.push(pos);
    
    this.drawSegment(this.currentStroke, this.tempPoints.length - 2);
    
    if (this.onDrawMove) {
      this.onDrawMove(pos);
    }
  }

  endDraw(event) {
    if (!this.isDrawing || !this.currentStroke) return;
    
    this.isDrawing = false;
    
    if (this.currentStroke.points.length > 0) {
      this.strokes.push(this.currentStroke);
      
      if (this.onDrawEnd) {
        this.onDrawEnd(this.currentStroke);
      }
    }
    
    this.currentStroke = null;
    this.tempPoints = [];
  }

  drawSegment(stroke, startIdx) {
    if (startIdx < 0 || startIdx >= stroke.points.length - 1) return;
    
    this.ctx.strokeStyle = stroke.color;
    this.ctx.lineWidth = stroke.width;
    this.ctx.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
    
    const points = stroke.points.slice(startIdx);
    
    if (points.length >= 2) {
      this.ctx.beginPath();
      this.ctx.moveTo(points[0].x, points[0].y);
      
      for (let i = 1; i < points.length; i++) {
        this.ctx.lineTo(points[i].x, points[i].y);
      }
      
      this.ctx.stroke();
    }
    
    this.ctx.globalCompositeOperation = 'source-over';
  }

  drawStroke(stroke) {
    if (!stroke || !stroke.points || stroke.points.length === 0) return;
    
    this.ctx.strokeStyle = stroke.color;
    this.ctx.lineWidth = stroke.width;
    this.ctx.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
    
    drawSmoothLine(this.ctx, stroke.points);
    
    this.ctx.globalCompositeOperation = 'source-over';
  }

  redrawAll() {
    this.ctx.fillStyle = '#ffffff';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    
    for (const stroke of this.strokes) {
      this.drawStroke(stroke);
    }
    
    console.log(`[Canvas] Redrawn ${this.strokes.length} strokes`);
  }

  addRemoteStroke(stroke) {
    this.strokes.push(stroke);
    this.drawStroke(stroke);
  }

  syncStrokes(strokes) {
    this.strokes = strokes || [];
    this.redrawAll();
    console.log(`[Canvas] Synced ${this.strokes.length} strokes from server`);
  }

  undoStroke(strokeId) {
    const idx = this.strokes.findIndex(s => s.id === strokeId);
    if (idx !== -1) {
      this.strokes.splice(idx, 1);
      this.redrawAll();
      console.log(`[Canvas] Undone stroke: ${strokeId}`);
    }
  }

  redoStroke(stroke) {
    this.strokes.push(stroke);
    this.drawStroke(stroke);
    console.log(`[Canvas] Redone stroke: ${stroke.id}`);
  }

  updateRemoteCursor(userId, x, y, username, color) {
    this.remoteCursors.set(userId, { x, y, username, color });
    this.needsRedraw = true;
  }

  removeRemoteCursor(userId) {
    this.remoteCursors.delete(userId);
    this.needsRedraw = true;
  }

  startRenderLoop() {
    const render = () => {
      if (this.needsRedraw) {
        this.drawRemoteCursors();
        this.needsRedraw = false;
      }
      this.animationFrameId = requestAnimationFrame(render);
    };
    render();
  }

  drawRemoteCursors() {
    clearCanvas(this.cursorCtx, this.cursorCanvas.width, this.cursorCanvas.height);
    
    this.remoteCursors.forEach((cursor, userId) => {
      this.drawCursor(cursor.x, cursor.y, cursor.username, cursor.color);
    });
  }

  drawCursor(x, y, username, color) {
    this.cursorCtx.beginPath();
    this.cursorCtx.arc(x, y, 6, 0, Math.PI * 2);
    this.cursorCtx.fillStyle = color;
    this.cursorCtx.fill();
    this.cursorCtx.strokeStyle = '#ffffff';
    this.cursorCtx.lineWidth = 2;
    this.cursorCtx.stroke();
    
    this.cursorCtx.font = '12px Arial';
    this.cursorCtx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    this.cursorCtx.fillRect(x + 10, y + 10, this.cursorCtx.measureText(username).width + 10, 20);
    this.cursorCtx.fillStyle = '#ffffff';
    this.cursorCtx.fillText(username, x + 15, y + 24);
  }

  setTool(tool) {
    this.tool = tool;
    console.log(`[Canvas] Tool changed to: ${tool}`);
  }

  setColor(color) {
    this.color = color;
    console.log(`[Canvas] Color changed to: ${color}`);
  }

  setWidth(width) {
    this.width = width;
    console.log(`[Canvas] Width changed to: ${width}`);
  }

  setUser(userId, userColor) {
    this.userId = userId;
    this.userColor = userColor;
    this.color = userColor;
    console.log(`[Canvas] User set: ${userId}, Color: ${userColor}`);
  }

  clear() {
    this.strokes = [];
    this.currentStroke = null;
    this.tempPoints = [];
    this.redrawAll();
  }

  destroy() {
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
    }
    console.log('[Canvas] Destroyed');
  }
}