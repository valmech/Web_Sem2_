using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Rendering;
using Microsoft.EntityFrameworkCore;
using System.Diagnostics;
using WebLab3.Data;
using WebLab3.Models;

namespace WebLab3.Controllers
{
    public class HomeController : Controller
    {
        private readonly ApplicationDbContext _context;

        public HomeController(ApplicationDbContext context)
        {
            _context = context;
        }

        public IActionResult Index()
        {
            return View();
        }

        public IActionResult Privacy()
        {
            return View();
        }

        public async Task<IActionResult> Buy()
        {
            var properties = await _context.Objects
                .AsNoTracking()
                .Include(property => property.TypeHouse)
                .ToListAsync();

            return View(properties);
        }

        public async Task<IActionResult> Create()
        {
            await PopulateTypeHousesAsync();
            return View();
        }

        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> Create(
            [Bind("Address,Area,Price,Rooms,Floor,Condition,TypeHouseId")] Objects property)
        {
            var typeHouseExists = await _context.TypeHouses
                .AnyAsync(typeHouse => typeHouse.Id == property.TypeHouseId);

            if (!typeHouseExists)
            {
                ModelState.AddModelError(nameof(Objects.TypeHouseId), "Оберіть тип нерухомості зі списку.");
            }

            if (ModelState.IsValid)
            {
                _context.Objects.Add(property);
                await _context.SaveChangesAsync();
                TempData["SuccessMessage"] = "Об’єкт нерухомості успішно збережено.";
                return RedirectToAction(nameof(Buy));
            }

            await PopulateTypeHousesAsync(property.TypeHouseId);
            return View(property);
        }

        [ResponseCache(Duration = 0, Location = ResponseCacheLocation.None, NoStore = true)]
        public IActionResult Error()
        {
            return View(new ErrorViewModel { RequestId = Activity.Current?.Id ?? HttpContext.TraceIdentifier });
        }

        private async Task PopulateTypeHousesAsync(int? selectedTypeHouseId = null)
        {
            var typeHouses = await _context.TypeHouses
                .AsNoTracking()
                .OrderBy(typeHouse => typeHouse.Name)
                .ToListAsync();

            ViewData["TypeHouseId"] = new SelectList(typeHouses, "Id", "Name", selectedTypeHouseId);
        }
    }
}
