import {stepGuard} from './guard.mjs?v=107';
import {stepScout} from './scout.mjs?v=107';
import {stepInterceptor} from './interceptor.mjs?v=107';

// The authoritative tick delegates here once. None of the strategies knows
// about the other strategies, Phaser, the network, or how a slot ID is spelled.
export const enemyStrategies=Object.freeze({
 guard:stepGuard,
 scout:stepScout,
 interceptor:stepInterceptor,
});
