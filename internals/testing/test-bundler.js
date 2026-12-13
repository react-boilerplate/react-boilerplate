// Runs before every test file (vitest `setupFiles`).
import '@testing-library/jest-dom/vitest';
// Replaces generated styled-components class hashes with stable placeholders
// and prints the component CSS in snapshots
import 'jest-styled-components/vitest';
