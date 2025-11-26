# TODO: Add Authentication to Accommodation System

## 1. Update server.js
- Add JWT secret and import jsonwebtoken
- Modify login route to return JWT token
- Add middleware for verifying JWT
- Create admin user on server start if not exists

## 2. Update subservers/accommodation.js
- Add authentication middleware to protected routes (post, edit, delete, etc.)
- Allow admin to view all pending posts without email filter

## 3. Update public/adminpanel/acc.html
- Add login form for admin
- Protect the page with authentication
- Use JWT for API calls

## 4. Update public/postpage/accommodationpost.html
- Replace localStorage with JWT-based authentication
- Add login/signup if not authenticated
- Use JWT for API calls

## 5. Test the system
- Ensure admin can login and approve/reject posts
- Ensure users can login and post/manage their posts
- Ensure public pages work without auth
