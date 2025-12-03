# Therapy Section Update Plan

## Backend Updates (subservers/therapy.js)
- [ ] Add interested array to TherapySchema
- [ ] Add /interest route for expressing interest
- [ ] Add /:id/interested route for viewing interested users (poster or admin)
- [ ] Add /:id/admin-edit route for admin full edit
- [ ] Improve /admin/all route to use authentication like accommodation
- [ ] Update /public route to support filters (search, location, services)

## Frontend Updates

### public/therapy.html
- [ ] Add search and filter section like accommodation.html
- [ ] Update loadTherapists function to handle filters
- [ ] Change modal from "Contact Therapist" to "Express Interest" like accommodation
- [ ] Update modal to collect name, email, phone, message
- [ ] Update sendInterest function to call /interest route

### public/adminpanel/the.html
- [x] Add filters for all, pending, approved, rejected like acc.html
- [x] Add edit functionality (prompt for title/description edit)
- [x] Add view interested users button for approved posts
- [x] Add view live link for approved posts
- [x] Update loadPosts to use auth and handle filters

### public/postpage/therapypost.html
- [x] Add view interested users button in actions for approved posts
- [x] Add viewInterestedUsers function like accommodationpost.html

## Testing
- [x] Backend routes updated and server starts successfully (therapy.js mounted)
- [x] Frontend files updated with new functionality
- [x] All code changes implemented to match accommodation section
- [ ] Manual testing required: public dashboard filters, interest expression, admin panel, view interested users
