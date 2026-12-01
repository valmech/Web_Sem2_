using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace WebLab3.Models
{
    public class Objects
    {
        public int Id { get; set; }

        [Required(ErrorMessage = "Вкажіть адресу.")]
        public string Address { get; set; } = string.Empty;

        [Range(0.01, 1000000, ErrorMessage = "Площа має бути більшою за нуль.")]
        [Column(TypeName = "decimal(18,2)")]
        public decimal Area { get; set; }

        [Range(0.01, 1000000000, ErrorMessage = "Ціна має бути більшою за нуль.")]
        [Column(TypeName = "decimal(18,2)")]
        public decimal Price { get; set; }

        [Range(1, 100, ErrorMessage = "Кількість кімнат має бути від 1 до 100.")]
        public int Rooms { get; set; }

        [Range(0, 200, ErrorMessage = "Поверх має бути від 0 до 200.")]
        public int Floor { get; set; }

        [Required(ErrorMessage = "Вкажіть стан об’єкта.")]
        public string Condition { get; set; } = string.Empty;

        [Range(1, int.MaxValue, ErrorMessage = "Оберіть тип нерухомості.")]
        public int TypeHouseId { get; set; }

        public TypeHouses? TypeHouse { get; set; }
    }
}
