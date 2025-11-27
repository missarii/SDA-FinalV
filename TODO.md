# Social Section Upgrade Plan

## Backend Updates (subservers/social.js)
- [ ] Add JWT authentication middleware
- [ ] Add 'interested' array to Social schema
- [ ] Secure post creation with authentication
- [ ] Secure photo upload with authentication
- [ ] Add admin routes: pending, approve, reject, admin/all, admin-edit
- [ ] Add interested management: get interested, express interest
- [ ] Add filters to public route (search, type, location)
- [ ] Update edit and delete to require authentication

## Frontend Updates
- [ ] Update public/social.html to add search and filter options
- [ ] Update public/adminpanel/soc.html to add "View Interested" button
- [ ] Update public/postpage/socialpost.html to use authentication

## Testing
- [ ] Test authentication and admin features
- [ ] Verify interested users functionality
