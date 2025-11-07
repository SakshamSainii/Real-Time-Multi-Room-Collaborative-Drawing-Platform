class DrawingState {
  constructor(roomId) {
    this.roomId = roomId;
    this.strokes = [];
    this.redoStack = [];
    this.activeStrokes = new Map();
  }

  addStroke(stroke) {
    if (!stroke.id || !stroke.userId || !stroke.points || !Array.isArray(stroke.points)) {
      console.error('Invalid stroke:', stroke);
      return null;
    }

    this.strokes.push(stroke);
    this.redoStack = [];
    
    return stroke;
  }

  startStroke(userId, strokeData) {
    this.activeStrokes.set(userId, {
      ...strokeData,
      points: []
    });
  }

  addPointToActiveStroke(userId, point) {
    const stroke = this.activeStrokes.get(userId);
    if (stroke) {
      stroke.points.push(point);
    }
  }

  endStroke(userId) {
    const stroke = this.activeStrokes.get(userId);
    if (stroke && stroke.points.length > 0) {
      this.activeStrokes.delete(userId);
      return this.addStroke(stroke);
    }
    this.activeStrokes.delete(userId);
    return null;
  }

  undo() {
    if (this.strokes.length === 0) {
      return null;
    }

    const removedStroke = this.strokes.pop();
    this.redoStack.push(removedStroke);
    
    return removedStroke;
  }

  redo() {
    if (this.redoStack.length === 0) {
      return null;
    }

    const restoredStroke = this.redoStack.pop();
    this.strokes.push(restoredStroke);
    
    return restoredStroke;
  }

  getAllStrokes() {
    return this.strokes;
  }

  getStateSummary() {
    return {
      roomId: this.roomId,
      totalStrokes: this.strokes.length,
      redoAvailable: this.redoStack.length,
      activeDrawing: this.activeStrokes.size
    };
  }

  clear() {
    this.strokes = [];
    this.redoStack = [];
    this.activeStrokes.clear();
  }
}

class DrawingStateManager {
  constructor() {
    this.roomStates = new Map();
  }

  getOrCreateState(roomId) {
    let state = this.roomStates.get(roomId);
    if (!state) {
      state = new DrawingState(roomId);
      this.roomStates.set(roomId, state);
    }
    return state;
  }

  getState(roomId) {
    return this.roomStates.get(roomId) || null;
  }

  deleteState(roomId) {
    if (roomId === 'default') return;
    
    const deleted = this.roomStates.delete(roomId);
    if (deleted) {
      console.log(`State deleted for room ${roomId}`);
    }
  }

  getAllStatesSummary() {
    const summary = {};
    this.roomStates.forEach((state, roomId) => {
      summary[roomId] = state.getStateSummary();
    });
    return summary;
  }
}

module.exports = { DrawingStateManager, DrawingState };