/**
 * Example: How to use the logging system in src/pose/gestures.ts
 *
 * This shows practical usage patterns for adding logs to gesture detection
 */

import { logger } from './logger';

// Example 1: Simple logging of gesture detection
export function detectJump(landmarks: any[]): boolean {
  logger.log('jump_detection_start');

  // Hip position calculation
  const leftHip = landmarks[23]; // MediaPipe landmark index for left hip
  const rightHip = landmarks[24]; // MediaPipe landmark index for right hip
  const hipY = (leftHip.y + rightHip.y) / 2;

  logger.log('jump_height_calculated', { hipY: hipY.toFixed(3) });

  const isJump = hipY < 0.3; // Example threshold

  if (isJump) {
    logger.log('jump_detected', { confidence: leftHip.visibility });
  }

  return isJump;
}

// Example 2: Using timers for performance-critical operations
export function detectGesture(landmarks: any[]): string | null {
  logger.startTimer('gesture_detection_full');

  // Multiple steps in gesture detection
  const jog = detectJogging(landmarks);
  const jump = detectJump(landmarks);
  const roll = detectRoll(landmarks);

  logger.endTimer('gesture_detection_full', {
    jogDetected: jog,
    jumpDetected: jump,
    rollDetected: roll
  });

  if (jog) return 'jog';
  if (jump) return 'jump';
  if (roll) return 'roll';
  return null;
}

// Example 3: Logging with detailed metrics
function detectJogging(landmarks: any[]): boolean {
  logger.startTimer('jogging_detection');

  const leftWrist = landmarks[15];
  const rightWrist = landmarks[16];

  const amplitude = Math.abs(leftWrist.x - rightWrist.x);
  const isJogging = amplitude > 0.15;

  logger.endTimer('jogging_detection', {
    amplitude: amplitude.toFixed(3),
    threshold: 0.15,
    isJogging
  });

  return isJogging;
}

function detectRoll(_landmarks: any[]): boolean {
  logger.log('roll_detection', { hipDrop: 0.6 });
  return false; // Placeholder
}

// Example 4: Browser console usage
/*
Run these commands in browser console when VITE_LOGGING=true:

// View all logs
console.log(__logger.getLogs());

// Get statistics
__logger.printSummary();

// Export as text
console.log(__logger.exportLogs());

// Download as CSV
__logger.downloadLogs();

// Get formatted summary
console.log(__logger.getSummary());

// Clear logs
__logger.clear();
*/
