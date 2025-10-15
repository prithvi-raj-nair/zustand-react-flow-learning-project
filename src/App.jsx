import { useState, createContext, useContext, useMemo } from 'react'
import { Routes, Route, Link, Navigate } from 'react-router-dom'
import { create } from 'zustand'
import './App.css'
import CanvasPage from './pages/CanvasPage.jsx'

/**
 * Three implementations of the same Counter requirements on one page:
 * 1) Zustand store
 * 2) React useState (props drilling)
 * 3) React useContext (Context as app-level state container)
 *
 * Each section has three components:
 * - CountDisplay: shows current count
 * - CountControls: increment / decrement buttons
 * - CountReset: reset to 0
 *
 * Notes are included inline explaining trade-offs and how data flows.
 */

// =============================
// 1) Zustand implementation
// =============================

/**
 * Zustand store: a small, unopinionated state container for React.
 * - No Provider is needed; components subscribe directly to the store hook.
 * - Only the specific parts of state you select re-render when they change.
 */
const useCounterStore = create((set) => ({
  // Single source of truth for the counter value
  count: 0,
  // Action: increment by 1
  increment: () => set((state) => ({ count: state.count + 1 })),
  // Action: decrement by 1
  decrement: () => set((state) => ({ count: state.count - 1 })),
  // Action: reset to 0
  reset: () => set({ count: 0 }),
}))

function ZCountDisplay() {
  // Select just the count; this component re-renders only when count changes
  const count = useCounterStore((s) => s.count)
  return <div className="count">Count: {count}</div>
}

function ZCountControls() {
  // Select only the actions this component needs
  const increment = useCounterStore((s) => s.increment)
  const decrement = useCounterStore((s) => s.decrement)
  return (
    <div className="controls">
      <button onClick={increment}>Increment</button>
      <button onClick={decrement}>Decrement</button>
    </div>
  )
}

function ZCountReset() {
  const reset = useCounterStore((s) => s.reset)
  return (
    <div className="controls">
      <button onClick={reset}>Reset</button>
    </div>
  )
}

function ZustandSection() {
  /**
   * Comparison notes (Zustand vs others):
   * - Compared to useState: no prop drilling; children read/write directly to the store.
   * - Compared to useContext: no Provider and fine-grained subscriptions reduce re-renders.
   * - Scales well across app without coupling UI tree to state location.
   */
  return (
    <section className="section">
      <h2>Zustand Counter</h2>
      <p className="notes">
        Uses a global store without a Provider. Components subscribe only to what they need.
      </p>
      <ZCountDisplay />
      <ZCountControls />
      <ZCountReset />
    </section>
  )
}

// =============================
// 2) useState implementation
// =============================

/**
 * useState in a parent with functions passed down as props to children.
 * - Easiest to start with, but introduces prop drilling when many levels deep.
 * - Parent re-renders cause children to re-render (unless memoized), even if they
 *   only use a subset of the data.
 */
function USCountDisplay({ count }) {
  return <div className="count">Count: {count}</div>
}

function USCountControls({ onIncrement, onDecrement }) {
  return (
    <div className="controls">
      <button onClick={onIncrement}>Increment</button>
      <button onClick={onDecrement}>Decrement</button>
    </div>
  )
}

function USCountReset({ onReset }) {
  return (
    <div className="controls">
      <button onClick={onReset}>Reset</button>
    </div>
  )
}

function UseStateSection() {
  const [count, setCount] = useState(0)

  const increment = () => setCount((c) => c + 1)
  const decrement = () => setCount((c) => c - 1)
  const reset = () => setCount(0)

  /**
   * Comparison notes (useState vs others):
   * - Compared to Zustand: must pass state and actions through props; harder at scale.
   * - Compared to useContext: simpler, but still couples state location to where children live.
   */
  return (
    <section className="section">
      <h2>useState Counter</h2>
      <p className="notes">Parent owns state; children receive values and actions via props.</p>
      <USCountDisplay count={count} />
      <USCountControls onIncrement={increment} onDecrement={decrement} />
      <USCountReset onReset={reset} />
    </section>
  )
}

// =============================
// 3) useContext implementation
// =============================

/**
 * Context: share state and actions without prop drilling.
 * - Any descendant can access the context value.
 * - All components that read from the same context value may re-render when it changes
 *   (unless the value is sliced or memoized carefully). Here we memoize the value object.
 */
const CounterContext = createContext(null)

function CounterProvider({ children }) {
  const [count, setCount] = useState(0)

  // Memoize to keep a stable object reference except when count changes
  const value = useMemo(() => ({
    count,
    increment: () => setCount((c) => c + 1),
    decrement: () => setCount((c) => c - 1),
    reset: () => setCount(0),
  }), [count])

  return (
    <CounterContext.Provider value={value}>{children}</CounterContext.Provider>
  )
}

function useCounterContext() {
  const ctx = useContext(CounterContext)
  if (!ctx) throw new Error('useCounterContext must be used within CounterProvider')
  return ctx
}

function UCCountDisplay() {
  const { count } = useCounterContext()
  return <div className="count">Count: {count}</div>
}

function UCCountControls() {
  const { increment, decrement } = useCounterContext()
  return (
    <div className="controls">
      <button onClick={increment}>Increment</button>
      <button onClick={decrement}>Decrement</button>
    </div>
  )
}

function UCCountReset() {
  const { reset } = useCounterContext()
  return (
    <div className="controls">
      <button onClick={reset}>Reset</button>
    </div>
  )
}

function UseContextSection() {
  /**
   * Comparison notes (useContext vs others):
   * - Compared to useState: removes prop drilling; easier to share across deep trees.
   * - Compared to Zustand: requires Provider and may re-render broader parts of the tree.
   */
  return (
    <section className="section">
      <h2>useContext Counter</h2>
      <p className="notes">Shared via context to avoid prop drilling. Provider wraps this section.</p>
      <CounterProvider>
        <UCCountDisplay />
        <UCCountControls />
        <UCCountReset />
      </CounterProvider>
    </section>
  )
}

// =============================
// App: render all three sections
// =============================

function App() {
  /**
   * App-level router layout:
   * - "/" shows the existing counters comparison page (learners' playground)
   * - "/canvas" shows the React Flow canvas page we build in Phase 1
   *
   * We keep the counters content as the Home route so existing behavior is preserved.
   */
  return (
    <div style={{ padding: 24 }}>
      {/* Simple top nav to quickly switch between learning areas */}
      <nav style={{ display: 'flex', gap: 12, marginBottom: 24 }}>
        <Link to="/">Home</Link>
        <Link to="/canvas">Canvas</Link>
      </nav>

      <Routes>
        <Route
          path="/"
          element={(
            <>
              <h1>Counter Implementations: Zustand vs useState vs useContext</h1>
              <div className="grid">
                <ZustandSection />
                <UseStateSection />
                <UseContextSection />
              </div>
            </>
          )}
        />
        <Route path="/canvas" element={<CanvasPage />} />
        {/* Redirect unknown routes back to home for a simple DX */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  )
}

export default App
