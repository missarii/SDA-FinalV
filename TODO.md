# TODO: Fix Access Token Issue in Plan Management

## Backend Fixes (subservers/plan-manage.js)
- [x] Add missing `import jsonwebtoken from 'jsonwebtoken';`
- [x] Add `authenticate` middleware to GET `/:id` route
- [x] Add `authenticate` middleware to DELETE `/:id` route
- [x] Update DELETE route logic to use `req.user.email` instead of `req.body.posterEmail`
- [x] Add `authenticate` middleware to GET `/mine` route
- [x] Update GET `/mine` to use `req.user.email` and remove email query parameter

## Frontend Fixes (public/postpage/planpost.html)
- [x] Store token globally in `init()` after fetching user info
- [x] Add Authorization header to POST `/post` fetch in createBtn
- [x] Add Authorization header to PATCH `/:id` fetch in updateBtn
- [x] Add Authorization header to GET `/:id` fetch in loadPostForEdit
- [x] Add Authorization header to DELETE `/:id` fetch in deletePost
- [x] Update `loadMyPosts()` to remove `?email=` query parameter

## Testing
- [x] Test login and access to planpost.html
- [x] Test creating a new post
- [x] Test editing an existing post
- [x] Test deleting a post
- [x] Verify no "Access token required" errors
