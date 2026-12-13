# Routing via `react-router` and `redux-first-history`

`react-router` (v7) is the de-facto standard routing solution for react applications.
The thing is that with redux and a single state tree, the URL is part of that
state. `redux-first-history` takes care of synchronizing the location of our
application with the application state (`state.router.location`).

(See the [`redux-first-history` README](https://github.com/salvoravida/redux-first-history)
for more information)

## Usage

To add a new route, import the `Route` component and use it inside the `Routes` component (all part of the
[react-router API](https://reactrouter.com/start/library/routing)):

```JS
<Route path="/" element={<HomePage />} />
```

Top level routes are located in `App.js`. Routes match exactly by default; append `/*` to a path to let a
component render its own nested routes, and use `path="*"` for the not-found page.

If you want your route component (or any component for that matter) to be loaded asynchronously, use container or component generator with 'Do you want to load resources asynchronously?' option activated.

To go to a new page use the `push` function by `redux-first-history`:

```JS
import { push } from 'redux-first-history';

dispatch(push('/path/to/somewhere'));
```

You can do the same thing in a saga:

```JS
import { push } from 'redux-first-history'
import { put } from 'redux-saga/effects'

export function* mySaga() {
  yield put(push('/home'))
}
```

Inside components you can also use the router hooks directly: `useNavigate()`, `useLocation()`, `useParams()`.

## Child Routes

For example, if you have a route called `about` at `/about` and want to make a child route called `team` at `/about/our-team`,
declare the parent route with a trailing `/*` in `App.js` (`<Route path="/about/*" element={<AboutPage />} />`) and
create a `Routes` within the parent component using relative paths:

```JS
// AboutPage/index.js
import { Routes, Route } from 'react-router-dom';

function AboutPage() {
  return (
    <Routes>
      <Route path="our-team" element={<TeamPage />} />
    </Routes>
  );
}
```

You can read more in [`react-router`'s documentation](https://reactrouter.com/start/library/routing).
